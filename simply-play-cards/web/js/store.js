// Simply Play Cards — données gardées sur le téléphone (profil, liste des parties) et appels au serveur.
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };

/* ---------- profil et préférences ---------- */
export const QUICK0 = ['Bien joué !', 'Allez partenaire !', 'Aïe…', 'On y croit', 'Vite !'];
const PDEF = { name: '', av: 'b:0', back: { i: 0 }, felt: 'classique', score: 'moderne', vib: true, sound: true, theme: 'auto', avPhotos: [], backImgs: [], chatBar: true, bubbles: true, quick: QUICK0.slice(), notif: { turn: true, msg: false }, arch: { auto: 0, ttl: 0 }, newOpts: { target: 1000, rules: 'enforce', count: 'contract', dir: 'ccw', annonces: false, ta: false, surcoinche: true }, aiSkill: 3, aiRisk: 3, at: 0 };
export const P = Object.assign({}, PDEF, ls.get('spc.profile') || {});
P.newOpts = Object.assign({}, PDEF.newOpts, P.newOpts || {});
/* v2 : la photo d'avatar et l'image de dos restent disponibles même quand on choisit autre chose ; « Imposé » par défaut */
function migrate() {
  if ((P.v | 0) >= 2) return false;
  P.newOpts = Object.assign({}, PDEF.newOpts, P.newOpts || {}, { rules: 'enforce' });
  if (typeof P.av === 'string' && P.av.startsWith('data:')) { P.avPhoto = P.av; P.av = 'photo'; }
  if (P.back && typeof P.back.custom === 'string') { P.backImg = P.back.custom; P.back = { custom: 1 }; }
  P.v = 2; return true;
}
/* v3 : plusieurs photos d'avatar et images de dos, gardées dans le compte */
function migrate3() {
  if ((P.v | 0) >= 3) return false;
  P.avPhotos = Array.isArray(P.avPhotos) ? P.avPhotos : []; P.backImgs = Array.isArray(P.backImgs) ? P.backImgs : [];
  if (P.avPhoto && !P.avPhotos.includes(P.avPhoto)) P.avPhotos.unshift(P.avPhoto);
  if (P.av === 'photo') P.av = P.avPhotos.length ? 'p:' + P.avPhotos.indexOf(P.avPhoto || P.avPhotos[0]) : 'b:0';
  if (P.backImg && !P.backImgs.includes(P.backImg)) P.backImgs.unshift(P.backImg);
  if (P.back && P.back.custom) P.back = P.backImgs.length ? { c: Math.max(0, P.backImgs.indexOf(P.backImg)) } : { i: 0 };
  delete P.avPhoto; delete P.backImg; P.v = 3; return true;
}
if (migrate() | migrate3()) ls.set('spc.profile', P);
for (const k of ['quick', 'notif', 'arch']) if (!P[k]) P[k] = JSON.parse(JSON.stringify(PDEF[k]));
export const myAv = () => { const m = /^p:(\d+)$/.exec(P.av || ''); return m ? (P.avPhotos[+m[1]] || 'b:0') : (P.av || 'b:0'); };
export const profBack = () => (P.back && P.back.c != null && P.backImgs[P.back.c] ? { custom: P.backImgs[P.back.c] } : { i: (P.back && P.back.i) | 0 });
export const quickMsgs = () => (Array.isArray(P.quick) && P.quick.length ? P.quick : QUICK0);
export const SKINS = [['simple', 'Simply', 'Le style d’origine, clair ou sombre'], ['bistrot', 'Ardoise de bistrot', 'Ardoise sombre, craie et or']];
export function applyTheme() {
  const t = P.theme || 'auto', r = document.documentElement; if (t === 'auto') r.removeAttribute('data-theme'); else r.dataset.theme = t;
  const k = SKINS.some(x => x[0] === P.skin) ? P.skin : 'simple'; if (k === 'simple') r.removeAttribute('data-skin'); else r.dataset.skin = k;
  try { localStorage.setItem('spc.skin', k); } catch (e) {}
  /* couleur de la barre d'état = fond du style */
  requestAnimationFrame(() => { const bg = getComputedStyle(r).getPropertyValue('--bg').trim(); document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', bg)); });
}
window.SPC_PREFS = P;
export function saveP(touch = true) { if (touch) P.at = Date.now(); if (!ls.set('spc.profile', P)) return false; vaultSoon(); appShare(); return true; }
/* appli Android : un seul profil pour la vue en ligne et la vue sans Internet (pseudo, avatars, dos, réglages, compte) */
function appShare() { try { if (window.SPCApp && SPCApp.saveProfile) SPCApp.saveProfile(JSON.stringify({ profile: P, acct: ls.get('spc.account') && ls.get('spc.account').account || null })); } catch (e) {} }
function appAdopt(json) {
  try { const d = JSON.parse(json || 'null'); if (!d || !d.profile || (d.profile.at || 0) <= (P.at || 0)) return false;
    for (const k of Object.keys(P)) if (!(k in d.profile)) delete P[k]; Object.assign(P, d.profile); ls.set('spc.profile', P);
    if (d.acct && location.protocol === 'http:') ls.set('spc.acctinfo', d.acct); return true; } catch (e) { return false; }
}
try { if (window.SPCApp && SPCApp.profile) appAdopt(SPCApp.profile()); } catch (e) {}
/* l'autre vue a changé le profil : on l'adopte tout de suite */
window.SPC_profile = json => { if (appAdopt(json)) { try { window.dispatchEvent(new Event('spc-profile')); } catch (e) {} } };
export const acctPseudo = () => { const a = ls.get('spc.account'), i = ls.get('spc.acctinfo'); return a && a.account ? a.account.pseudo || '' : (i && i.pseudo) || ''; };
export const myName = () => (P.name || '').trim() || acctPseudo() || 'Moi';

/* ---------- mes parties : jetons d'accès (comme les groupes de Cuenta mi !) ---------- */
export const GL = ls.get('spc.games') || [];           // [{gid, mid, token, title, at}]
export function saveGL() { ls.set('spc.games', GL); vaultSoon(); }
export const entry = gid => GL.find(g => g.gid === gid);
export function addGame(e) { const i = GL.findIndex(g => g.gid === e.gid); if (i >= 0) GL[i] = Object.assign(GL[i], e); else GL.unshift(Object.assign({ at: Date.now() }, e)); saveGL(); }
export function onlyGame(gid) { const l = GL.filter(g => g.gid === gid); if (l.length && l.length !== GL.length) { GL.splice(0, GL.length, ...l); saveGL(); } }
export function dropGame(gid) { const i = GL.findIndex(g => g.gid === gid); if (i >= 0) { GL.splice(i, 1); saveGL(); } }

/* ---------- appels au serveur ---------- */
const MSG = {
  db_connect: 'Le serveur n’arrive pas à joindre sa base de données.', acct_db: 'La base des comptes est inaccessible.', too_many_attempts: 'Trop d’essais : réessaie dans quelques minutes.',
  bad_code: 'Code d’invitation inconnu.', seat_taken: 'Cette place vient d’être prise.', game_deleted: 'Cette partie a été supprimée.', game_not_found: 'Partie introuvable.',
  unauthorized: 'Accès refusé (tu as peut-être quitté cette partie).', admin_only: 'Réservé à l’organisateur de la partie.', not_started: 'La partie n’a pas commencé.', no_seat: 'Prends d’abord une place à la table.',
  bad_name: 'Choisis un pseudo.', avatar_too_big: 'Image trop lourde.', bad_email: 'Adresse e-mail invalide.', bad_pseudo: 'Pseudo invalide.', bad_acct_pw: 'Mot de passe : 8 caractères au moins.',
  email_taken: 'Un compte existe déjà avec cette adresse.', bad_login: 'E-mail ou mot de passe incorrect.', acct_disabled: 'Ce compte est désactivé.', bad_reset: 'Lien expiré ou déjà utilisé.',
  game_running: 'Les règles se changent au lancement ou en recommençant la partie.', too_many_members: 'Trop de joueurs inscrits dans cette partie.', already_seated: 'Tu as déjà une place.', player_present: 'Ce joueur est encore connecté : laisse-lui un peu de temps.', seat_ai: 'Cette place est déjà tenue par une IA.', network: 'Pas de connexion au serveur.', offline: 'Pas disponible sans Internet.', moved: 'Cette partie continue en ligne.', syncing: 'Transfert en cours, un instant…', local_only: 'Réservé au téléphone hôte.', no_online_url: 'Indique d’abord l’adresse de ton site.',
};
export const errMsg = e => MSG[e && e.code] || (e && e.code ? 'Erreur : ' + e.code : 'Erreur inattendue');
export async function api(method, path, body, token, signal) {
  let r;
  try { r = await fetch('/api/v1' + path, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : JSON.stringify(body), signal, cache: 'no-store' }); }
  catch (e) { if (e && e.name === 'AbortError') throw e; const x = new Error('network'); x.code = 'network'; x.status = 0; throw x; }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok) { const x = new Error((j && j.error) || 'http_' + r.status); x.code = (j && j.error) || 'http_' + r.status; x.status = r.status; x.data = j; throw x; }
  return j;
}

/* ---------- compte (base séparée) : coffre chiffré côté serveur avec profil + liste des parties ---------- */
export const A = ls.get('spc.account') || null;          // {token, account:{email,pseudo}, vrev}
export const acct = { get: () => ls.get('spc.account'), set: v => ls.set('spc.account', v), del: () => ls.del('spc.account') };
let vt = null, vbusy = false;
export function vaultSoon() { if (!acct.get()) return; clearTimeout(vt); vt = setTimeout(vaultPush, 1500); }
export function vaultData() { return { profile: P, games: GL.map(g => ({ gid: g.gid, mid: g.mid, token: g.token, title: g.title, at: g.at })) }; }
export function mergeVault(d) {
  if (!d) return false; let ch = false;
  if (Array.isArray(d.games)) for (const g of d.games) if (g && g.gid && g.token && !entry(g.gid)) { GL.push(g); ch = true; }
  if (d.profile && (d.profile.at || 0) > (P.at || 0)) { const v = P.v; Object.assign(P, d.profile); if ((d.profile.v | 0) < 2) { P.v = 0; migrate(); } if ((P.v | 0) < 3) migrate3(); ls.set('spc.profile', P); ch = true; }
  if (ch) ls.set('spc.games', GL);
  return ch;
}
export async function vaultPush() {
  const a = acct.get(); if (!a || vbusy) return; vbusy = true;
  try { const r = await api('PUT', '/acct/vault', { base: a.vrev || 0, data: vaultData() }, a.token); a.vrev = r.vrev; acct.set(a); }
  catch (e) {
    if (e.code === 'vault_conflict') { try { const g = await api('GET', '/acct/vault', undefined, a.token); mergeVault(g.data); a.vrev = g.vrev; acct.set(a); vbusy = false; return vaultPush(); } catch (e2) {} }
    else if (e.status === 401) { acct.del(); }
  } finally { vbusy = false; }
}
export async function vaultPull() {
  const a = acct.get(); if (!a) return false;
  try { const g = await api('GET', '/acct/vault', undefined, a.token); const ch = mergeVault(g.data); a.vrev = g.vrev; a.account = g.account; acct.set(a); if (ch || !g.data) vaultPush(); return ch; }
  catch (e) { if (e.status === 401) acct.del(); return false; }
}
