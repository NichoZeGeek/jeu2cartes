// Simply Play Cards — accueil (mes parties), création, invitation, profil, compte. Routage par #/… comme Cuenta mi !.
import { $, $$, esc, sleep, toast, sheet, closeSheet, ask, avHTML, avatarSVG, BANK, BACKS, backCSS, fmtDate, icon, IC, setHTML } from './util.js';
import { P, saveP, myName, myAv, profBack, acctPseudo, GL, saveGL, entry, addGame, dropGame, api, errMsg, acct, vaultPull, vaultPush } from './store.js';
import { pickImage, editImage } from './editor.js';
import { OFF, detect, homeCard, homeClick, modeClick, syncClick, syncStatus, showSync, openExternal } from './offline.js';
import { openGame, closeGame, current, gameClick, rulesForm, rulesTxt, setTab, scoreTiles } from './game.js';

let MINE = []; let homeTab = 'live'; let mineT = null;
const route = () => (location.hash || '#/').slice(1);

/* ================= routage ================= */
function go() {
  const r = route(); closeSheet();
  let m;
  if ((m = r.match(/^\/g\/([a-z0-9]{6,16})(?:\/(\w+))?$/))) { if (openGame(m[1], m[2])) return; toast('Cette partie n’est pas dans ta liste.'); location.hash = '#/'; return; }
  closeGame(); $('#home').hidden = false;
  if ((m = r.match(/^\/c\/([a-z0-9]{6,16})\/([a-z0-9]{6,16})\/([A-Za-z0-9_-]{20,})$/))) { if (!entry(m[1])) addGame({ gid: m[1], mid: m[2], token: m[3], title: 'Partie' }); history.replaceState(null, '', '#/g/' + m[1] + '/jeu'); toast('Partie ajoutée sur cet appareil'); return go(); }
  if ((m = r.match(/^\/j\/([a-z0-9]{6,16})$/))) return joinScreen(m[1]);
  if ((m = r.match(/^\/reset\/([A-Za-z0-9_-]{20,})$/))) return resetScreen(m[1]);
  if (r === '/encours') { const l = lastGame(); if (l && entry(l)) { location.replace('#/g/' + l + '/jeu'); return; } toast('Aucune partie récente : crée-en une ou rejoins tes amis.'); location.replace('#/'); return; }
  if (r === '/nouvelle') return newScreen();
  if (r === '/profil') return profileScreen();
  if (r === '/compte') return accountScreen();
  homeScreen();
}
addEventListener('hashchange', go);

/* ================= coquille de l'accueil ================= */
function shell(title, body, navOn, sub) {
  clearInterval(mineT);
  $('#home').innerHTML = `<div class=hh>${navOn ? '' : `<a class=ic href="#/" aria-label="Retour">${icon(IC.back, 24)}</a>`}<div><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${navOn ? `<a class=meb href="#/profil" aria-label="Mon profil">${avHTML(myAv())}</a>` : ''}</div><div class=pad id=hb>${body}</div>
  ${navOn ? `<nav class=bn aria-label="Navigation principale">${[['#/', 'Parties', IC.list, 'home'], ['#/encours', 'Partie en cours', IC.cards, 'encours'], ['#/profil', 'Profil', IC.user, 'profil'], ['#/compte', 'Compte', IC.key, 'compte']].map(([h, l, ic, k]) => `<a href="${h}" class="${navOn === k ? 'on' : ''}">${icon(ic, 24)}<span>${l}</span></a>`).join('')}</nav>` : ''}`;
  $('#home').scrollTop = 0;
}

/* ================= mes parties ================= */
async function refreshMine() {
  if (!GL.length) { MINE = []; return; }
  try { const r = await api('POST', '/mine', { tokens: GL.map(g => g.token) }); MINE = r.games.map(x => Object.assign({}, x, { e: GL[x.i] })); }
  catch (e) { if (!MINE.length) MINE = GL.map(g => ({ e: g, gid: g.gid, title: g.title, offline: true })); }
}
function homeScreen() {
  shell('Simply Play Cards', '<div class=m style="padding:20px;text-align:center">Chargement…</div>', 'home', `Coinche entre amis · bonjour ${esc(myName())}`);
  const draw = () => {
    if (route() !== '/' && route() !== '') return;
    const gone = MINE.filter(x => x.gone), live = MINE.filter(x => !x.gone && !x.archived && !x.deleted), arch = MINE.filter(x => !x.gone && (x.archived || x.deleted));
    const card = x => {
      const pub = x.pub || {}, me = x.seat != null ? x.seat & 1 : 0, sc = pub.scores || [0, 0];
      const st = x.moved ? '<span class="tag on">Continue en ligne</span>' : x.deleted ? '<span class="tag neg">Supprimée</span>' : x.status === 'lobby' ? '<span class=tag>Salon</span>' : pub.phase === 'over' ? '<span class=tag>Terminée</span>' : x.myTurn ? '<span class="tag on">À toi de jouer</span>' : '<span class=tag>En cours</span>';
      return `<div class="c gcard"><a class=gl href="#/g/${esc(x.gid)}"><div class=row style="justify-content:space-between;flex-wrap:nowrap"><b class=gt>${esc(x.title || 'Partie')}</b>${st}</div>
        <div class=m>${(x.names || []).map(n => esc(n.n) + (n.ai ? ' (IA)' : '')).join(' · ')}</div>
        ${x.status === 'play' && x.pub ? `<div class=scr><span class=pos>Nous ${sc[me]}</span><span>Eux ${sc[1 - me]}</span><span class=m>/ ${x.target} · manche ${pub.round || 1}${x.match > 1 ? ` · partie n°${x.match}` : ''}</span></div>` : ''}</a>
        <button class=ic data-a="gmenu" data-g="${esc(x.gid)}" aria-label="Plus d’options">${icon(IC.dots)}</button></div>`;
    };
    const open = homeScreen.openArch ? ' open' : '';
    setHTML($('#hb'), `${homeCard()}${live.length ? live.map(card).join('') : '<div class="c empty"><div class=m>Aucune partie en cours. Crée une partie et invite tes amis, ou joue contre 3 IA.</div></div>'}
      ${arch.length ? `<details class=archs${open}><summary>Archivées (${arch.length})</summary>${arch.map(card).join('')}</details>` : ''}
      ${gone.length ? `<div class=m style="text-align:center;margin-top:8px">${gone.length} partie(s) n’existe(nt) plus. <button class=lnk data-a="cleangone">Les retirer</button></div>` : ''}
      <div class=fabs><a class="b p fabb" href="#/nouvelle">${icon(IC.plus)}<span>Nouvelle partie</span></a><button class="b fabb" data-a="joincode">${icon(IC.link)}<span>Rejoindre</span></button></div>`);
    const d = $('#hb details'); if (d) d.ontoggle = () => { homeScreen.openArch = d.open; };
  };
  refreshMine().then(draw); if (MINE.length) draw();
  mineT = setInterval(() => { if (!document.hidden && (route() === '/' || route() === '')) refreshMine().then(draw); }, 15000);
}
/* « … » d'une partie : archiver / désarchiver, puis supprimer (organisateur) ou retirer de ma liste (autres joueurs) */
function gameMenu(gid) {
  const x = MINE.find(y => y.gid === gid) || { gid, e: entry(gid) }, adm = x.role === 'admin' && !x.deleted;
  if (x.moved) { sheet(`<h2>${esc(x.title || 'Partie')}</h2><p class=m>Cette partie continue sur le site en ligne.</p><div class=col>${OFF.app ? `<button class="b p w" data-a="synclinks" data-g="${esc(gid)}">Liens des joueurs</button>` : ''}${x.url ? `<button class="b w" data-a="openon" data-u="${esc(x.url)}">Ouvrir ma partie en ligne</button>` : ''}<button class="b w d" data-a="gforget" data-g="${esc(gid)}">Retirer de ma liste</button><button class="b w" data-a="shx">Fermer</button></div>`); return; }
  sheet(`<h2>${esc(x.title || 'Partie')}</h2><div class=col>${x.deleted ? '<div class=m style="margin-bottom:6px">Cette partie a été supprimée par son organisateur.</div>' : `<a class="b w" href="#/g/${esc(gid)}">Ouvrir</a><button class="b w" data-a="garch" data-g="${esc(gid)}" data-v="${x.archived ? 0 : 1}">${x.archived ? 'Désarchiver' : 'Archiver'}</button>`}
    ${adm ? `<button class="b w d" data-a="gdel" data-g="${esc(gid)}">Supprimer la partie (pour tous)</button>` : `<button class="b w d" data-a="gforget" data-g="${esc(gid)}">Retirer de ma liste</button>`}<button class="b w" data-a="shx">Fermer</button></div>`);
}
function newScreen() {
  const o = Object.assign({}, P.newOpts); let skill = P.aiSkill || 3, risk = P.aiRisk || 3;
  const d = new Date(), def = `Coinche du ${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}`;
  shell('Nouvelle partie', `<div class=c><label class=lab for=ntitle>Nom de la partie</label><input type=text id=ntitle maxlength="60" value="${esc(def)}">
    <label class=lab for=nname>Ton pseudo</label><div class=row style="flex-wrap:nowrap"><button class=avb data-a="goprof" aria-label="Changer mon avatar">${avHTML(myAv())}</button><input type=text id=nname maxlength="24" value="${esc(P.name || acctPseudo())}" placeholder="Ton pseudo"></div></div>
   <div class=c><h2>Règles</h2><div id=nrules></div></div>
   <div class=c><h2>Les IA</h2><div class=m>${esc(aiJoke())}</div>${aiNameInputs('nai')}<div id=nai></div></div>
   <button class="b p w" data-a="create" data-v="lobby">Créer et inviter des amis</button><button class="b w" data-a="create" data-v="play">Jouer tout de suite contre 3 IA</button>`);
  const rr = () => { $('#nrules').innerHTML = rulesForm(o); $('#nai').innerHTML = `<span class=lab>Niveau</span><div class=seg>${[1, 2, 3, 4, 5].map(x => `<button type=button class="${skill === x ? 'on' : ''}" data-n="skill" data-v="${x}">${x}</button>`).join('')}</div><span class=lab>Prise de risque</span><div class=seg>${[[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']].map(([x, l]) => `<button type=button class="${risk === x ? 'on' : ''}" data-n="risk" data-v="${x}">${l}</button>`).join('')}</div>`; };
  rr();
  $('#nrules').onclick = e => { const x = e.target.closest('[data-o]'); if (!x) return; const k = x.dataset.o, v = x.dataset.v; o[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v; rr(); };
  $('#nai').onclick = e => { const x = e.target.closest('[data-n]'); if (!x) return; if (x.dataset.n === 'skill') skill = +x.dataset.v; else risk = +x.dataset.v; rr(); };
  newScreen.get = () => ({ o, skill, risk });
}
async function createGame(start, btn) {
  const { o, skill, risk } = newScreen.get(); const name = $('#nname').value.trim(); if (!name) { toast('Choisis un pseudo'); $('#nname').focus(); return; }
  P.name = name; P.newOpts = o; P.aiSkill = skill; P.aiRisk = risk; saveP();
  btn.disabled = true;
  try {
    const names = [0, 1, 2].map(i => ($('#nai' + i).value || '').trim() || aiNames()[i]);
    const r = await api('POST', '/games', { title: $('#ntitle').value.trim(), name, av: myAv(), back: profBack(), look: { felt: P.felt || 'classique', score: P.score || 'moderne' }, opts: o, ai: names.map(n => ({ name: n, skill, risk })), start: start === 'play' });
    addGame({ gid: r.gid, mid: r.mid, token: r.token, title: $('#ntitle').value.trim() || 'Coinche', felt: P.felt, score: P.score });
    location.hash = `#/g/${r.gid}/${start === 'play' ? 'jeu' : 'joueurs'}`;
  } catch (e) { toast(errMsg(e)); btn.disabled = false; }
}

/* ================= rejoindre une partie (lien, QR code ou code) ================= */
async function joinScreen(code) {
  shell('Rejoindre une partie', '<div class=m style="padding:20px;text-align:center">Chargement…</div>');
  let inv; try { inv = await api('GET', '/invite/' + code); } catch (e) { $('#hb').innerHTML = `<div class=c><p>${esc(errMsg(e))}</p><a class="b w" href="#/">Retour</a></div>`; return; }
  const have = entry(inv.gid);
  if (have) { $('#hb').innerHTML = `<div class=c><h2>${esc(inv.title)}</h2><p class=m>Tu fais déjà partie de cette partie.</p><a class="b p w" href="#/g/${esc(inv.gid)}">Ouvrir la partie</a></div>`; return; }
  let pick = inv.seats.findIndex(s => s.k === 'ai');
  const POS = [[50, 86], [86, 46], [50, 12], [14, 46]];
  const draw = () => {
    $('#hb').innerHTML = `<div class=c><h2>${esc(inv.title)}</h2><div class=m>${esc(rulesTxt(inv.opts))}${inv.status === 'play' ? ' · partie déjà commencée : tu prends la place d’une IA, avec ses cartes' : ''}</div></div>
     <div class=c><label class=lab for=jname>Ton pseudo</label><div class=row style="flex-wrap:nowrap"><button class=avb data-a="goprofj" aria-label="Changer mon avatar">${avHTML(myAv())}</button><input type=text id=jname maxlength="24" value="${esc(P.name || acctPseudo())}" placeholder="Ton pseudo"></div></div>
     <div class=c><div class=m style="margin-bottom:8px">Choisis ta place (Nord-Sud contre Est-Ouest)</div><div class=minit>${inv.seats.map((s, i) => `<button class="mseat${s.k === 'ai' ? '' : ' taken'}${pick === i ? ' on' : ''}" style="left:${POS[i][0]}%;top:${POS[i][1]}%" ${s.k === 'ai' ? `data-a="jseat" data-v="${i}"` : 'disabled'}><span class=av>${avHTML(s.av, s.k === 'ai')}</span><small>${esc(s.name)}${s.k === 'ai' ? ' (IA)' : ''}</small></button>`).join('')}</div></div>
     <button class="b p w" data-a="dojoin" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? 'Aucune place libre' : 'Rejoindre la partie'}</button>`;
  };
  draw();
  joinScreen.ctx = { code, inv, setPick: i => { pick = i; P.name = $('#jname').value; draw(); }, pick: () => pick };
}
async function doJoin(btn) {
  const c = joinScreen.ctx, name = $('#jname').value.trim(); if (!name) { toast('Choisis un pseudo'); return; }
  P.name = name; saveP(); btn.disabled = true;
  try { const r = await api('POST', '/invite/' + c.code, { seat: c.pick(), name, av: myAv() }); addGame({ gid: r.gid, mid: r.mid, token: r.token, title: c.inv.title }); if (r.pending) { toast('Demande envoyée à l’organisateur : il doit accepter que tu prennes cette place.', 5000); } location.hash = `#/g/${r.gid}/jeu`; }
  catch (e) { toast(errMsg(e)); btn.disabled = false; if (e.code === 'seat_taken') joinScreen(c.code); }
}
function joinCodeSheet() {
  sheet(`<h2>Rejoindre une partie</h2><div class=m>Saisis le code d’invitation (ou ouvre le lien reçu, ou scanne le QR code avec l’appareil photo).</div><label class=lab for=jcode>Code</label><input type=text id=jcode maxlength="40" autocapitalize="off" autocomplete="off" placeholder="ex. 6muctvmq"><div class=acts style="margin-top:12px"><button class=b data-a="shx">Annuler</button><button class="b p" id=jgo>Continuer</button></div>`);
  const go2 = () => { let v = $('#jcode').value.trim().toLowerCase(); const m = v.match(/\/j\/([a-z0-9]{6,16})/); if (m) v = m[1]; if (!/^[a-z0-9]{6,16}$/.test(v)) { toast('Code invalide'); return; } closeSheet(); location.hash = '#/j/' + v; };
  $('#jgo').onclick = go2; $('#jcode').onkeydown = e => { if (e.key === 'Enter') go2(); }; setTimeout(() => $('#jcode').focus(), 50);
}

/* ================= profil : pseudo, avatar, dos des cartes, styles ================= */
const FELTS = [['classique', 'Classique'], ['ardoise', 'Tableau d’écolier'], ['bistrot', 'Bistrot']];
const q = s => s.replace(/"/g, '&quot;');
function avBank(action) {
  return `<div class=bank>${BANK.map((b, i) => `<button class="${P.av === 'b:' + i ? 'on' : ''}" data-a="${action}" data-v="${i}" aria-label="Personnage ${i + 1}">${avatarSVG(b[0], b[1], false)}</button>`).join('')}${P.avPhoto ? `<button class="${P.av === 'photo' ? 'on' : ''}" data-a="${action}" data-v="photo" aria-label="Ma photo"><img src="${esc(P.avPhoto)}" alt=""></button>` : ''}</div>`;
}
const aiNames = () => { const n = Array.isArray(P.aiNames) ? P.aiNames : []; return ['Agathe', 'Francis', 'Manon'].map((d, i) => (n[i] || '').trim() || d); };
const aiJoke = () => { const n = aiNames(); return `Il te manque des potes pour jouer ? Pas de problème : ${n[0]}, ${n[1]} et ${n[2]} ont toujours envie de jouer à la belote !`; };
const aiNameInputs = id => `<div class=ainames>${aiNames().map((n, i) => `<label class=sr for=${id}${i}>Nom de l’IA ${i + 1}</label><input type=text id=${id}${i} maxlength="20" value="${esc(n)}">`).join('')}</div>`;
const lastGame = () => { try { return localStorage.getItem('spc.last'); } catch (e) { return null; } };
function profileScreen() {
  shell('Mon profil', '', 'profil', 'Visible par les autres joueurs');
  const draw = () => {
    $('#hb').innerHTML = `<div class=c><label class=lab for=pname>Pseudo</label><input type=text id=pname maxlength="24" value="${esc(P.name)}" placeholder="${esc(acctPseudo() || 'Ton pseudo')}">
      <span class=lab>Avatar</span>${avBank('setav')}
      <div class=row style="margin-top:4px"><button class=up style="flex:1" data-a="avup">Importer une photo…</button>${P.avPhoto ? '<button class="up" style="flex:none;width:auto;padding:11px 14px" data-a="avedit">Retoucher ma photo</button>' : ''}</div></div>
     <div class=c><span class=lab style="margin-top:0">Dos des cartes</span><div class=backs>${BACKS.map((b, i) => `<button class="${!P.back.custom && (P.back.i | 0) === i ? 'on' : ''}" style="background:${q(b)}" data-a="setbk" data-v="${i}" aria-label="Dos ${i + 1}"></button>`).join('')}${P.backImg ? `<button class="${P.back.custom ? 'on' : ''}" style="background:${q(backCSS({ custom: P.backImg }))}" data-a="setbk" data-v="img" aria-label="Mon image"></button>` : ''}</div>
      <button class=up data-a="bkup">Importer une image pour le dos…</button><div class=m style="margin-top:6px">Dans les parties que tu crées, tous les joueurs voient ce dos.</div></div>
     <div class=c><span class=lab style="margin-top:0">Tapis de jeu</span><div class=felts>${FELTS.map(([k, l]) => `<button class="felt-${k}${P.felt === k ? ' on' : ''}" data-a="setfelt" data-v="${k}"><span>${l}</span></button>`).join('')}</div>
      <span class=lab>Tableau des scores</span>${scoreTiles(P.score, 'setscore')}
      <span class=lab>Ces choix servent de valeurs par défaut ; chaque partie peut avoir les siens (onglet Joueurs).</span>
      <div style="margin-top:10px"><button class="tg ${P.vib ? 'on' : ''}" data-a="tgvib"><span>Vibrations</span><i></i></button><button class="tg ${P.sound ? 'on' : ''}" data-a="tgsnd"><span>Bruit des cartes</span><i></i></button></div></div>
     <div class=c><h2>Les IA</h2><div class="m joke">${esc(aiJoke())}</div><span class=lab>Leurs noms par défaut</span>${aiNameInputs('pai')}
      <span class=lab>Niveau</span><div class=seg>${[1, 2, 3, 4, 5].map(x => `<button class="${(P.aiSkill || 3) === x ? 'on' : ''}" data-a="setaisk" data-v="${x}">${x}</button>`).join('')}</div>
      <span class=lab>Prise de risque</span><div class=seg>${[[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']].map(([x, l]) => `<button class="${(P.aiRisk || 3) === x ? 'on' : ''}" data-a="setairk" data-v="${x}">${l}</button>`).join('')}</div></div>
     <div class=m style="text-align:center">Le pseudo et l’avatar sont mis à jour dans toutes tes parties.</div>`;
    const n = $('#pname'); n.onchange = () => { P.name = n.value.trim(); saveP(); pushProfile(); };
    [0, 1, 2].forEach(i => { const x = $('#pai' + i); x.onchange = () => { const v = aiNames(); v[i] = x.value.trim() || v[i]; P.aiNames = v; saveP(); profileScreen.draw(); }; });
    $$('.meb').forEach(m => m.innerHTML = avHTML(myAv()));
  };
  draw(); profileScreen.draw = draw;
}
let ppT; function pushProfile() { clearTimeout(ppT); ppT = setTimeout(() => { for (const g of GL) api('POST', `/g/${g.gid}/me`, { name: myName(), av: myAv() }, g.token).catch(() => {}); }, 800); }
function loadImg(src) { return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); }
async function avatarUpload(again, done) {
  const im = again && P.avPhoto ? await loadImg(P.avPhoto) : await pickImage(); if (!im) return;
  const url = await editImage(im, 'avatar'); if (!url) return; P.avPhoto = url; P.av = 'photo'; if (!saveP()) toast('Photo trop lourde pour ce téléphone'); else toast('Avatar mis à jour'); pushProfile(); $$('.meb').forEach(m => m.innerHTML = avHTML(myAv())); if (done) done(); else if (profileScreen.draw && route() === '/profil') profileScreen.draw();
}
function avatarSheet(done) {
  sheet(`<h2>Ton avatar</h2>${avBank('pickav')}<button class=up data-a="avup2">Importer une photo…</button><button class="b w" data-a="shx">Fermer</button>`);
  avatarSheet.done = done;
}
const refreshAvBtn = () => $$('.avb[data-a^="goprof"]').forEach(x => x.innerHTML = avHTML(myAv()));
async function backUpload() { const im = await pickImage(); if (!im) return; const url = await editImage(im, 'back'); if (!url) return; P.backImg = url; P.back = { custom: 1 }; if (!saveP()) { toast('Image trop lourde pour ce téléphone'); } document.documentElement.style.setProperty('--back', backCSS(profBack())); toast('Nouveau dos de cartes'); profileScreen.draw && profileScreen.draw(); }

/* ================= compte (base séparée, comme Cuenta mi !) ================= */
function accountScreen() {
  if (OFF.on) { shell('Mon compte', `<div class=c><h2>Sans Internet</h2><p class=m>Les comptes se gèrent sur le site en ligne. Ici, ton profil (pseudo, avatar, dos, tapis) reste enregistré sur ce téléphone.</p></div>`, 'compte'); return; }
  const a = acct.get();
  if (a) {
    shell('Mon compte', `<div class=c><h2>${esc(a.account.pseudo)}</h2><div class=m>${esc(a.account.email)}</div><p class=m>Ton profil et la liste de tes parties sont sauvegardés (chiffrés) et retrouvés sur tes autres appareils.</p>
      <button class="b w" data-a="vsync">Synchroniser maintenant</button></div>
     <div class=c><h2>Mot de passe</h2><label class=lab for=pw0>Mot de passe actuel</label><input type=password id=pw0 autocomplete="current-password"><label class=lab for=pw1>Nouveau mot de passe</label><input type=password id=pw1 autocomplete="new-password"><button class="b w" data-a="chpw">Changer le mot de passe</button></div>
     <div class=c><button class="b w" data-a="logout">Se déconnecter</button><button class="b w d" data-a="delacct">Supprimer mon compte…</button></div>`, 'compte');
    return;
  }
  shell('Mon compte', `<div class=c><p class=m>Le compte est facultatif : il sert à retrouver ton profil et tes parties sur un autre téléphone ou après avoir vidé le navigateur.</p>
    <div class=seg id=atab><button class=on data-a="atab" data-v="in">Se connecter</button><button data-a="atab" data-v="up">Créer un compte</button></div>
    <form id=aform autocomplete="on"><div id=apseudo hidden><label class=lab for=aps>Pseudo</label><input type=text id=aps maxlength="40" value="${esc(P.name)}"></div>
     <label class=lab for=aem>E-mail</label><input type=email id=aem autocomplete="email" style="width:100%"><label class=lab for=apw>Mot de passe</label><input type=password id=apw autocomplete="current-password" style="width:100%">
     <button class="b p w" id=ago>Se connecter</button></form><button class=lnk data-a="forgot">Mot de passe oublié ?</button></div>`, 'compte');
  let mode = 'in';
  $('#atab').onclick = e => { const x = e.target.closest('[data-v]'); if (!x) return; mode = x.dataset.v; $$('#atab button').forEach(b => b.classList.toggle('on', b === x)); $('#apseudo').hidden = mode !== 'up'; $('#ago').textContent = mode === 'up' ? 'Créer mon compte' : 'Se connecter'; $('#apw').autocomplete = mode === 'up' ? 'new-password' : 'current-password'; };
  $('#aform').onsubmit = async e => {
    e.preventDefault(); const btn = $('#ago'); btn.disabled = true;
    try {
      const body = { email: $('#aem').value.trim(), password: $('#apw').value }; if (mode === 'up') body.pseudo = $('#aps').value.trim() || myName();
      const r = await api('POST', mode === 'up' ? '/acct/signup' : '/acct/login', body);
      acct.set({ token: r.token, account: r.account, vrev: r.vrev });
      if (!P.name.trim() && r.account && r.account.pseudo) { P.name = r.account.pseudo; saveP(); pushProfile(); }
      const ch = await vaultPull(); if (!ch) await vaultPush(); document.documentElement.style.setProperty('--back', backCSS(profBack()));
      toast(mode === 'up' ? 'Compte créé' : 'Connecté : tes parties sont synchronisées'); accountScreen();
    } catch (x) { toast(errMsg(x)); btn.disabled = false; }
  };
}
function resetScreen(tok) {
  shell('Nouveau mot de passe', `<div class=c><label class=lab for=rp1>Nouveau mot de passe (8 caractères au moins)</label><input type=password id=rp1 autocomplete="new-password" style="width:100%"><button class="b p w" id=rgo>Enregistrer</button></div>`);
  $('#rgo').onclick = async () => { try { await api('POST', '/acct/reset', { token: tok, password: $('#rp1').value }); toast('Mot de passe changé : connecte-toi'); location.hash = '#/compte'; } catch (e) { toast(errMsg(e)); } };
}

/* ================= clics ================= */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'shx') { closeSheet(); return; }
  if (a === 'home') { location.hash = '#/'; return; }
  if (a === 'forget') { dropGame(b.dataset.g); closeSheet(); location.hash = '#/'; return; }
  if (syncClick(a, b)) return;
  if (modeClick(a)) return;
  if (OFF.on && await homeClick(a)) { if (route() === '/' || route() === '') homeScreen(); return; }
  if (current() && !$('#game').hidden) { if (a === 'prof') { location.hash = '#/profil'; return; } if (await gameClick(a, b)) return; }
  switch (a) {
    case 'setaisk': P.aiSkill = +b.dataset.v; saveP(); profileScreen.draw(); break;
    case 'setairk': P.aiRisk = +b.dataset.v; saveP(); profileScreen.draw(); break;
    case 'gdel': { const g = entry(b.dataset.g); closeSheet(); if (g && await ask('Supprimer la partie ?', 'Elle disparaîtra pour tous les joueurs. L’administrateur du site peut la restaurer pendant 30 jours.', 'Supprimer', true)) { try { await api('DELETE', `/g/${g.gid}`, undefined, g.token); dropGame(g.gid); MINE = MINE.filter(x => x.gid !== g.gid); toast('Partie supprimée'); homeScreen(); } catch (x) { toast(errMsg(x)); } } break; }
    case 'gmenu': gameMenu(b.dataset.g); break;
    case 'synclinks': { const x = MINE.find(y => y.gid === b.dataset.g); const st = await syncStatus(b.dataset.g); if (st) showSync(st, x && x.title); break; }
    case 'openon': openExternal(b.dataset.u); break;
    case 'garch': { const g = entry(b.dataset.g); closeSheet(); if (g) await api('POST', `/g/${g.gid}/archive`, { on: b.dataset.v === '1' }, g.token).catch(x => toast(errMsg(x))); await refreshMine(); homeScreen(); break; }
    case 'gforget': if (await ask('Retirer de ma liste ?', 'La partie continue pour les autres joueurs. Tu pourras y revenir avec le lien d’invitation.', 'Retirer', true)) { dropGame(b.dataset.g); MINE = MINE.filter(x => x.gid !== b.dataset.g); homeScreen(); } break;
    case 'cleangone': { const gone = MINE.filter(x => x.gone).map(x => x.e && x.e.gid); gone.forEach(dropGame); MINE = MINE.filter(x => !x.gone); homeScreen(); break; }
    case 'joincode': joinCodeSheet(); break;
    case 'create': createGame(b.dataset.v, b); break;
    case 'goprof': case 'goprofj': avatarSheet(refreshAvBtn); break;
    case 'pickav': P.av = b.dataset.v === 'photo' ? 'photo' : 'b:' + b.dataset.v; saveP(); pushProfile(); closeSheet(); if (avatarSheet.done) avatarSheet.done(); break;
    case 'avup2': closeSheet(); avatarUpload(false, avatarSheet.done); break;
    case 'jseat': joinScreen.ctx.setPick(+b.dataset.v); break;
    case 'dojoin': doJoin(b); break;
    case 'setav': P.av = b.dataset.v === 'photo' ? 'photo' : 'b:' + b.dataset.v; saveP(); pushProfile(); profileScreen.draw(); break;
    case 'avup': avatarUpload(false); break;
    case 'avedit': avatarUpload(true); break;
    case 'setbk': P.back = b.dataset.v === 'img' ? { custom: 1 } : { i: +b.dataset.v }; saveP(); document.documentElement.style.setProperty('--back', backCSS(profBack())); profileScreen.draw(); break;
    case 'bkup': backUpload(); break;
    case 'setfelt': P.felt = b.dataset.v; saveP(); profileScreen.draw(); break;
    case 'setscore': P.score = b.dataset.v; saveP(); profileScreen.draw(); break;
    case 'tgvib': P.vib = !P.vib; saveP(); profileScreen.draw(); break;
    case 'tgsnd': P.sound = !P.sound; saveP(); profileScreen.draw(); break;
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
document.documentElement.style.setProperty('--back', backCSS(profBack()));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
detect().then(() => {
  if (!OFF.on) vaultPull().then(ch => { if (ch && (route() === '/' || route() === '')) refreshMine().then(homeScreen); });
  go();
  /* appli : l'état du Wi-Fi local et d'Internet change, on rafraîchit la carte de l'accueil */
  if (OFF.app) window.SPC_onNet = () => import('./offline.js').then(m => m.refreshInfo()).then(() => { if (route() === '/' || route() === '') homeScreen(); });
});
