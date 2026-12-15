// Simply Play Cards — maquettes cliquables des écrans réservés à l'appli Android (parties sans Internet, Wi-Fi local),
// pour valider l'ergonomie dans la version web. Rien n'est envoyé au serveur.
import { $, esc, sheet, closeSheet, toast, avatarSVG, BANK, icon, IC } from './util.js';
import { qrSvg } from './qr.js';

export const APPONLY = `<div class=appband>${icon(IC.phonedev, 18)}<span>Fonction disponible uniquement dans l’application Android (Google Play) — aperçu pour validation</span></div>`;
export const STORE_URL = 'https://github.com/NichoZeGeek/jeu2cartes/releases';

const FAKE = [
  { id: 'l1', title: 'Avion pour Lisbonne', names: ['Toi', 'Agathe (IA)', 'Léa', 'Francis (IA)'], sc: [420, 310], round: 6, tag: 'À toi de jouer', on: true },
  { id: 'l2', title: 'Camping des Pins', names: ['Toi', 'Marc', 'Léa', 'Paul'], sc: [880, 940], round: 12, tag: 'En cours' },
  { id: 'l3', title: 'Coinche du dimanche 2', names: ['Toi', 'Manon (IA)', 'Léa', 'Agathe (IA)'], sc: [1020, 610], round: 9, tag: 'Terminée' },
];
const av = i => { const b = BANK[i % BANK.length]; return avatarSVG(b[0], b[1], false); };

export function localMockH() {
  return `<div class=promo><div class=phn><div class=phs>${icon(IC.wifi, 40)}<b>Sans Internet</b><small>avion · camping · cave</small></div></div>
    <div><h2>Jouez partout, même sans réseau</h2><ul class=ticks><li>Un téléphone Android crée un Wi-Fi local : les amis le rejoignent avec un QR code.</li><li>Les invités jouent dans leur navigateur, <b>iPhone compris</b>, sans rien installer.</li><li>Retour d’Internet : la partie passe en ligne en un geste, chacun reçoit son lien.</li></ul>
    <div class=row style="margin-top:10px"><a class="b p" href="${STORE_URL}" target=_blank rel=noopener>${icon(IC.play, 18)} Télécharger l’appli (version d’essai)</a><span class=m style="align-self:center">Bientôt sur Google Play</span></div></div></div>
   ${APPONLY}
   <div class=mockt>Mes parties sans Internet (sur ce téléphone)</div>
   ${FAKE.map(x => `<div class="c gcard mock"><button class=gl data-a="mkopen" data-v="${x.id}"><div class=row style="justify-content:space-between;flex-wrap:nowrap"><b class=gt>${esc(x.title)}</b><span class="tag${x.on ? ' on' : ''}">${x.tag}</span></div>
      <div class=m>${x.names.map(esc).join(' · ')}</div><div class=scr><span class=pos>Nous ${x.sc[0]}</span><span>Eux ${x.sc[1]}</span><span class=m>/ 1000 · manche ${x.round}</span></div></button>
      <button class=ic data-a="mkmenu" data-v="${x.id}" aria-label="Plus d’options">${icon(IC.dots)}</button></div>`).join('')}
   <div class=fabs><button class="b p fabb" data-a="mknew">${icon(IC.plus)}<span>Nouvelle partie sans Internet</span></button></div>`;
}
export function wifiMockH() {
  const wq = 'WIFI:T:WPA;S:SimplyPlay-Nico;P:carte1234;;';
  return `${APPONLY}<div class="c wifiq"><div class=qr>${qrSvg(wq, 210, '#14301f', 'QR code du Wi-Fi local')}</div>
     <h2>Rejoindre le Wi-Fi de ce téléphone</h2><div class=m>Réseau <b>SimplyPlay-Nico</b> · mot de passe <b>carte1234</b></div>
     <div class=m style="margin-top:6px">Scanne ce QR code avec l’appareil photo, puis le QR code d’invitation de la partie.</div>
     <div class=row style="justify-content:center;margin-top:10px"><button class="b s" data-a="mkx" data-v="Wi-Fi local arrêté">Arrêter le Wi-Fi</button><button class="b s" data-a="mkx" data-v="Ouverture des réglages du point d’accès">Point d’accès du téléphone…</button><button class="b s" data-a="mkx" data-v="QR code imprimé">Imprimer</button></div></div>
   <div class=c><h2>Connectés <span class=cnt>3</span></h2>
     ${[['Toi (ce téléphone)', 0, 'hôte'], ['Léa', 3, 'iPhone · Safari'], ['Marc', 5, 'Android · Chrome']].map(([n, i, d]) => `<div class=who><div class=av>${av(i)}</div><div class=nm><b>${esc(n)}</b><span class=m>${d} · <span class=pos>connecté</span></span></div></div>`).join('')}
     <div class=m style="margin-top:6px">Le chiffre sur l’onglet indique le nombre d’appareils connectés, toi compris.</div></div>`;
}
/* « … » d'une partie locale (maquette) */
export function mockMenu(id) {
  const x = FAKE.find(y => y.id === id) || FAKE[0];
  sheet(`<h2>${esc(x.title)}</h2><div class="appband sm">${icon(IC.phonedev, 16)}<span>Aperçu : appli Android</span></div><div class=col>
    <button class="b w" data-a="mkopen" data-v="${x.id}">Ouvrir</button>
    <button class="b p w" data-a="mktransfer" data-k="up" data-v="${esc(x.title)}">${icon(IC.swap, 18)} Passer la partie en ligne</button>
    <button class="b w" data-a="mkx" data-v="Partie archivée">Archiver</button><button class="b w d" data-a="mkx" data-v="Partie supprimée">Supprimer la partie</button><button class="b w" data-a="shx">Fermer</button></div>`);
}
/* pop-up de transfert au milieu de l'écran, avec les étapes (maquette) */
export function transferMock(kind, title) {
  closeSheet();
  const up = kind === 'up', steps = up
    ? ['Vérification de la connexion à Internet', 'Envoi des joueurs, des scores et de la manche en cours', 'Création des liens des joueurs sur le site', 'Arrêt de la partie sur ce téléphone']
    : ['Récupération de la partie sur le site', 'Installation sur ce téléphone', 'Création du Wi-Fi local', 'Envoi des nouveaux liens aux autres joueurs'];
  const p = document.createElement('div'); p.className = 'xfer'; p.innerHTML = `<div class=xfc role=dialog aria-modal=true aria-live=polite>
    <div class=gpt>${up ? 'Passage en ligne' : 'Passage sans Internet'}</div><div class=m>${esc(title || 'Partie')} — aperçu de l’appli Android</div>
    <div class=xbar><i></i></div><ol class=xsteps>${steps.map(s => `<li>${s}</li>`).join('')}</ol><div class=xend hidden></div></div>`;
  document.body.appendChild(p);
  const lis = p.querySelectorAll('li'), bar = p.querySelector('.xbar i'); let k = 0;
  const tick = () => {
    lis.forEach((li, i) => { li.className = i < k ? 'ok' : i === k ? 'cur' : ''; }); bar.style.width = `${Math.round(k / steps.length * 100)}%`;
    if (k < steps.length) { k++; setTimeout(tick, 900); return; }
    const e = p.querySelector('.xend'); e.hidden = false;
    e.innerHTML = `<b class=pos>${up ? 'La partie continue en ligne' : 'La partie continue sans Internet'}</b><div class=m>${up ? 'Chaque joueur reçoit son lien personnel (QR code, copier, envoyer).' : 'Les autres joueurs rejoignent le Wi-Fi du téléphone, puis scannent leur QR code.'}</div><div class=acts><button class=b data-a="mkclose">Fermer</button><button class="b p" data-a="mkclose">Voir les liens des joueurs</button></div>`;
  };
  tick();
}
export function mockClick(a, b) {
  switch (a) {
    case 'mkmenu': mockMenu(b.dataset.v); return true;
    case 'mkopen': toast('Aperçu : la partie s’ouvrirait ici (servie par ce téléphone)'); closeSheet(); return true;
    case 'mknew': toast('Aperçu : création d’une partie sur ce téléphone, sans Internet'); return true;
    case 'mktransfer': transferMock(b.dataset.k, b.dataset.v); return true;
    case 'mkclose': { const x = document.querySelector('.xfer'); if (x) x.remove(); return true; }
    case 'mkx': closeSheet(); toast('Aperçu : ' + b.dataset.v); return true;
  }
  return false;
}
