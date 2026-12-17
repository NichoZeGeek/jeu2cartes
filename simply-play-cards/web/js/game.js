// Simply Play Cards — une partie en réseau : synchronisation, rôle d'hôte (moteur, IA, annulation), tapis, gestes, onglets.
// L'hôte est un joueur humain élu par le serveur ; il applique les actions de tous (moteur belote.js), fait jouer les IA
// et publie l'état complet + une vue filtrée par place. Les autres ne reçoivent que leur vue (ils ne voient jamais les mains adverses).
import { $, $$, sleep, RN, clamp, esc, BACKS, cardHTML, BANK, avatarSVG, sOf, isRed, SYM, VS, SUITS, SUITN, suitH, bidH, bidT, mult, avHTML, backCSS, toast, sheet, closeSheet, sheetOpen, ask, buzz, snap, icon, IC } from './util.js';
import { P, saveP, api, errMsg, myName, myAv, profBack, entry, addGame, dropGame, saveGL, quickMsgs, QUICK0, GL as GLs0 } from './store.js';
const GLs = () => GLs0;
import { lineChart, pieChart } from './charts.js';
import { OFF, isGuest, base, copyText, shareText, doPrint, askSync, syncStatus, showSync, movedSheet, localLinks } from './offline.js';
import { qrSvg, qrCanvas } from './qr.js';
import { slam, fistSVG } from './fx.js';
import { Voice } from './rtc.js';
import { setHTML } from './util.js';
const logH = x => x.t === 'pass' ? 'Passe' : x.t === 'coinche' ? 'Coinche !' : x.t === 'surcoinche' ? 'Surcoinche !' : bidH(x.v, x.s);
const BEL = window.BEL;
const UNDO_GRACE = 1800, UNDOABLE = new Set(['bid', 'pass', 'coinche', 'noCoinche', 'surcoinche', 'noSurcoinche', 'declare', 'play']);
const team = p => p & 1;

let G = null;
export const current = () => G;

/* ================= IA dans un Web Worker (repli : fil principal) ================= */
let W = null, wid = 0; const wq = new Map();
try { W = new Worker('js/ai-worker.js'); W.onmessage = e => { const r = wq.get(e.data.id); if (r) { wq.delete(e.data.id); r(e.data.a); } }; W.onerror = () => { W = null; for (const r of wq.values()) r(undefined); wq.clear(); }; } catch (e) { W = null; }
function aiCompute(st, p, cfg) {
  const local = () => { try { return BEL.aiAct(st, p, cfg); } catch (e) { return null; } };
  if (!W) return Promise.resolve(local());
  return new Promise(res => { const id = ++wid; let done = false; const fin = a => { if (done) return; done = true; res(a === undefined ? local() : a); }; wq.set(id, fin); setTimeout(() => { if (wq.has(id)) { wq.delete(id); fin(undefined); } }, 6000); try { W.postMessage({ id, st, p, cfg }); } catch (e) { wq.delete(id); fin(undefined); } });
}

/* ================= ouverture / fermeture ================= */
export function openGame(gid, tab) {
  const e = entry(gid); if (!e) return false;
  try { if (window.SPCApp && SPCApp.setLast) SPCApp.setLast(gid); } catch (x) {}
  if (G && G.gid === gid) { if (tab) G.tab = tab; showTab(); return true; }
  closeGame();
  G = { gid, e, alive: true, tab: tab || 'jeu', M: { ver: 0, mver: 0, cseq: 0, status: '', host: false, seat: null, meta: null, seats: null, members: [], pub: null, rseq: 0 },
    V: null, H: null, seen: 0, epoch: -1, chat: [], log: [], unread: 0, pend: new Map(), D: { counts: [0, 0, 0, 0], trick: [], bids: {}, hand: [], last: [null, null, null, null] },
    animating: false, sel: null, p: 0, throwOff: null, dragX: null, zoom: { s: 1, x: 0, y: 0 }, cutK: 16, bv: null, bs: null, declDone: -1, net: 0, first: true, lats: [], tAct: 0, opt: null, rtcX: -1, voice: null, chatOpen: false, reqAsked: new Set(), offSince: {}, absAsked: {}, myReq: null };
  $('#home').hidden = true; $('#game').hidden = false; document.documentElement.classList.add('ingame'); try { localStorage.setItem('spc.last', gid); } catch (x) {}
  renderShell(); showTab(); loop(G);
  return true;
}
export function closeGame() { if (!G) return; G.alive = false; try { if (G.voice) G.voice.stop(); } catch (e) {} try { G.ctrl && G.ctrl.abort(); } catch (e) {} G = null; document.documentElement.style.setProperty('--back', backCSS(profBack())); $('#game').hidden = true; document.documentElement.classList.remove('ingame'); closeSheet(); }

/* ================= synchronisation (attente longue) ================= */
function kick() { if (G && G.ctrl) try { G.ctrl.abort(); } catch (e) {} }
async function loop(g) {
  while (g.alive) {
    const M = g.M, H = g.H;
    const q = `v=${H ? H.ver : M.ver}&m=${M.mver}&c=${M.cseq}&a=${H ? H.lastAct : 0}&h=${H ? 1 : 0}&s=${H && H.ver >= 0 && !H.needState ? 0 : 1}&r=${M.rseq}&p=${g.pend.size ? 1 : 0}&w=${g.first ? 0 : 1}&x=${g.rtcX}`;
    const t0 = Date.now(); g.first = false;
    try {
      g.ctrl = new AbortController();
      const r = await api('GET', `/g/${g.gid}/sync?${q}`, undefined, g.e.token, g.ctrl.signal);
      if (!g.alive) break; g.net = 0; netBadge(); onSync(g, r);
      if (Date.now() - t0 < 300 && r.ver === M.ver && !r.acts?.length && !r.chat && !r.meta && !r.rtc?.length) await sleep(900);
    } catch (e) {
      if (!g.alive) break; if (e && e.name === 'AbortError') continue;
      if (e.status === 410 && e.code === 'moved' && e.data) { const x = entry(g.gid); if (x) { x.moved = e.data.url; saveGL(); } try { if (g.voice) g.voice.stop(); } catch (y) {} movedSheet(e.data); break; }
      if (e.status === 410) { goneSheet('Cette partie a été supprimée par son organisateur.'); break; }
      if (e.status === 401) { goneSheet('Tu ne fais plus partie de cette partie.'); break; }
      g.net++; netBadge(); await sleep(Math.min(6000, 800 * g.net));
    }
  }
}
function netBadge() { const n = $('#net'); if (n) n.hidden = !G || G.net < 2; }
function goneSheet(t) { sheet(`<h2>Partie indisponible</h2><p class=m>${esc(t)}</p><div class=acts><button class=b data-a="home">Retour</button><button class="b d" data-a="forget" data-g="${esc(G.gid)}">Retirer de ma liste</button></div>`); }

function onSync(g, r) {
  const M = g.M, wasHost = !!g.H;
  M.status = r.status; M.seat = r.seat; M.hostMember = r.hostMember; M.me = r.me;
  if (r.xseq != null) { if (r.rtc && g.voice) for (const x of r.rtc) g.voice.signal(x.from, x.d); g.rtcX = r.xseq; }
  if (r.meta) { const prevSeats = M.seats; seatsDiff(prevSeats, r.seats, r.members); M.meta = r.meta; M.seats = r.seats; M.members = r.members; M.mver = r.mver; const e = entry(g.gid); if (e && e.title !== r.meta.title) addGame({ gid: g.gid, title: r.meta.title }); applyBack(); applyLook(); reqsR(); voiceSync(); pauseR(); if (!g.vAuto) { g.vAuto = 1; const e2 = entry(g.gid); if (e2 && e2.voice) setTimeout(() => { if (G === g && !(g.voice && g.voice.on)) voiceJoin(e2.voice === 'v'); }, 300); else { const me = M.members.find(x => x.id === r.me); if (me && me.media > 0) api('POST', `/g/${g.gid}/media`, { m: 0 }, g.e.token).catch(() => {}); } } }
  if (r.online) { let ch = false; for (const m of M.members) { const on = r.online.includes(m.id); if (m.online !== on) { m.online = on; ch = true; } } if (ch && G.tab === 'joueurs') tabR(); if (ch) voiceSync(); pauseR(); }
  if (r.chat) { for (const c of r.chat) if (!g.chat.some(x => x.id === c.id)) { g.chat.push(c); if (c.mid !== M.me && g.tab !== 'disc' && !(g.tab === 'jeu' && g.chatOpen)) g.unread++; if (c.mid !== M.me && !g.first) notifyMsg(c); if (c.mid !== M.me && chatOn() && bubOn()) bubble(seatOfMember(c.mid), c.t.length > 40 ? c.t.slice(0, 38) + '…' : c.t, false, true); } M.cseq = r.cseq; chatR(); }
  else if (r.cseq === M.cseq) M.cseq = r.cseq;
  if (r.res) for (const x of r.res) { const a = g.pend.get(x.id); g.pend.delete(x.id); M.rseq = Math.max(M.rseq, x.id); if (x.res && x.res.err) actionError(x.res, a); }
  if ('pub' in r) M.pub = r.pub;
  if (r.host) {
    if (r.state) delete r.state._undo;
    if (!g.H) { g.H = { st: r.state || null, ver: 'state' in r ? r.ver : -1, lastAct: 0, applied: new Set(), doneBuf: [], running: false, undo: null }; if (!('state' in r)) kick(); else if (wasHost === false && M.status === 'play') toast('Ton téléphone mène la partie'); }
    else if (r.ver > g.H.ver && !g.H.pushing) {
      if ('state' in r) { g.H.st = r.state; g.H.ver = r.ver; g.H.applied = new Set(); g.H.lastAct = 0; g.H.undo = null; g.H.needState = false; }
      else { g.H.needState = true; kick(); }
    }
    M.ver = g.H.ver;
    if (r.acts && r.acts.length) hostActs(r.acts);
    if (g.H.st) setView(viewFor(mySeat())); else setView(null);
    hostRun();
  } else {
    if (g.H) g.H = null;
    if ('view' in r) setView(r.view);
    M.ver = r.ver;
  }
  render();
}
function actionError(res, a) {
  G.posting = 0; G.tAct = 0; if (a && a.t === 'play' && G.opt) { G.opt = null; syncD(); $('#trick').innerHTML = ''; } paint();
  if (res.confirm && a && a.t === 'play') { confirmIllegal(res.err, () => act(Object.assign({}, a, { force: true }))); return; }
  gest(res.err); const he = a && a.t === 'play' ? $(`#hand .hc[data-c="${a.c}"]`) : null; if (he) { he.classList.remove('pending', 'shake'); void he.offsetWidth; he.classList.add('shake'); }
  layout(true);
}

/* ================= hôte ================= */
const mySeat = () => (G && G.M.seat != null ? G.M.seat : 0);
const seated = () => G && G.M.seat != null;
const seatK = p => G.M.seats && G.M.seats[p] ? G.M.seats[p] : { k: 'ai', name: '?' };
const isAI = p => seatK(p).k === 'ai';
const opts = () => (G.V && G.V.opts) || (G.M.meta && G.M.meta.opts) || {};
function viewFor(p) { const H = G.H, st = H.st, v = BEL.view(st, p); v.events = v.events.slice(-16); v.epoch = st.epoch || 0; v.undoBy = H.undo && H.undo.seq === st.seq ? H.undo.p : null; v.lastUndo = st.lastUndo || null; return v; }
function pubOf() { const st = G.H.st; return { phase: st.phase, round: st.round, scores: st.scores, turn: st.turn, dealer: st.dealer }; }
function createState() {
  const o = Object.assign({}, G.M.meta.opts, { variant: 'coinche' }), prev = G.H.st;
  const st = BEL.create(o); st.dealer = RN(4); st.epoch = ((prev && prev.epoch) || G.epoch || 0) + 1; G.H.st = st;
}
function hostApply(seat, a) {
  const H = G.H, st = H.st; if (!st) return { err: 'La partie démarre…' };
  if (a.t === 'undo') {
    const u = H.undo; if (!u || u.p !== seat || u.seq !== st.seq) return { err: 'Ce coup est déjà recouvert : impossible de l’annuler.' };
    const old = JSON.parse(u.before), ep = (st.epoch || 0) + 1; old.epoch = ep; old.lastUndo = { p: seat, epoch: ep }; H.st = old; H.undo = null; return { ok: 1 };
  }
  const undoable = UNDOABLE.has(a.t), before = undoable ? JSON.stringify(st) : null;
  const r = BEL.apply(st, seat, a); if (r.err) return r;
  H.undo = undoable ? { p: seat, seq: st.seq, before } : null; st.lastUndo = null;
  return r;
}
function hostActs(acts) {
  const H = G.H; let changed = false;
  for (const x of acts) {
    if (x.id <= H.lastAct || H.applied.has(x.id)) continue; H.applied.add(x.id); H.lastAct = Math.max(H.lastAct, x.id);
    const r = x.d && x.d.t === 'fix' ? hostFix(x.role === 'admin', x.d.op) : pausedList().length && x.d && x.d.t !== 'undo' ? { err: 'Partie en pause : on attend un joueur.' } : hostApply(x.seat, x.d || {}); H.doneBuf.push({ id: x.id, res: r.err ? { err: r.err, confirm: !!r.confirm } : null }); if (!r.err) changed = true;
  }
  if (changed) push(); else if (H.doneBuf.length) { const done = H.doneBuf.splice(0); api('POST', `/g/${G.gid}/ack`, { done }, G.e.token).catch(() => {}); }
}
async function push() {
  const g = G, H = g && g.H; if (!H || !H.st) return;
  if (H.pushing) { H.pushAgain = true; return; } H.pushing = true;
  try {
    do {
      H.pushAgain = false; const done = H.doneBuf.splice(0);
      const body = { base: H.ver, state: H.st, views: [0, 1, 2, 3].map(viewFor), pub: pubOf(), done };
      try { const r = await api('POST', `/g/${g.gid}/state`, body, g.e.token); H.ver = r.ver; g.M.ver = r.ver; }
      catch (e) { H.doneBuf.unshift(...done); if (e.status === 409) { H.ver = -1; kick(); break; } if (e.status === 410 || e.status === 401) break; await sleep(1500); H.pushAgain = true; }
    } while (H.pushAgain && g.alive && g.H === H);
  } finally { H.pushing = false; }
}
async function hostRun() {
  const g = G, H = g && g.H; if (!H) return; if (H.running) { H.again = true; return; } H.running = true;
  try {
    for (let guard = 0; guard < 600; guard++) {
      H.again = false; if (!g.alive || g.H !== H || g.M.status !== 'play') break;
      if (!H.st) { createState(); setView(viewFor(mySeat())); render(); await push(); continue; }
      const st = H.st; if (st.phase === 'end' || st.phase === 'over') break;
      if (pausedList().length) break;
      const need = BEL.needed(st).filter(p => isAI(p)); if (!need.length) break;
      let p = need[0]; if (st.turn != null && need.includes(st.turn)) p = st.turn; else if (st.phase === 'prep' && need.includes(st.dealer) && BEL.legal(st, st.dealer).shuffle) p = st.dealer;
      const seq = st.seq, wait = (H.undo && H.undo.seq === st.seq ? UNDO_GRACE : 0) + ({ prep: 250, bid: 750, coinche: 800, surco: 800, play: 620 }[st.phase] || 500), t0 = performance.now();
      const sk = seatK(p), a = await aiCompute(st, p, { skill: sk.skill || 3, risk: sk.risk || 3 });
      const rest = wait - (performance.now() - t0); if (rest > 0) await sleep(rest);
      if (!g.alive || g.H !== H || H.st !== st || st.seq !== seq || !isAI(p) || pausedList().length) continue;
      let r = a ? BEL.apply(st, p, a) : { err: 'rien' };
      if (r.err) { const L = BEL.legal(st, p); r = L.play ? BEL.apply(st, p, { t: 'play', c: L.play[0], force: true }) : L.pass ? BEL.apply(st, p, { t: 'pass' }) : L.coinche ? BEL.apply(st, p, { t: 'noCoinche' }) : L.surcoinche ? BEL.apply(st, p, { t: 'noSurcoinche' }) : r; if (r.err) break; }
      H.undo = null; st.lastUndo = null; setView(viewFor(mySeat())); render(); await push();
    }
  } catch (e) { console.error(e); }
  finally { H.running = false; }
  if (H.again && G === g) hostRun();
}

/* ================= actions du joueur ================= */
function uniqTitle(t) { const used = new Set(GLs().filter(x => x.gid !== G.gid).map(x => (x.title || '').toLowerCase())); if (!used.has(t.toLowerCase())) return t; const b0 = t.replace(/\s+\d+$/, ''); let n = 2; while (used.has(`${b0} ${n}`.toLowerCase())) n++; return `${b0} ${n}`; }
function hostFix(adm, op) { const H = G.H; if (!adm) return { err: 'Réservé à l’organisateur.' }; const r = BEL.fix(H.st, op); if (!r.err) { H.undo = null; if (mySeat() >= 0) { setView(viewFor(mySeat())); setTimeout(render, 0); } } return r; }
export function act(a) {
  if (!G) return false;
  if (a.t !== 'fix' && pausedList().length) { toast('Partie en pause : on attend ' + pausedList().map(x => x.mem.name).join(', ') + '.'); return false; }
  if (G.H && a.t === 'fix') { const r = hostFix(isAdmin(), a.op); if (r.err) toast(r.err); else { push(); render(); } return !r.err; }
  if (G.H) {
    const r = hostApply(mySeat(), a);
    if (r.confirm) { confirmIllegal(r.err, () => act(Object.assign({}, a, { force: true }))); return false; }
    if (r.err) { gest(r.err); return false; }
    setView(viewFor(mySeat())); render(); push(); hostRun(); return true;
  }
  if (!seated()) { gest('Prends d’abord une place à la table'); return false; }
  if (G.posting && Date.now() - G.posting < 8000 && a.t !== 'undo') { gest('Un instant…'); return false; }
  G.posting = Date.now(); G.tAct = performance.now(); ctlR();
  api('POST', `/g/${G.gid}/act`, { d: a }, G.e.token).then(r => { if (!G) return; G.pend.set(r.aid, a); kick(); }).catch(e => { if (!G) return; G.posting = 0; G.tAct = 0; if (a.t === 'play' && G.opt) { G.opt = null; syncD(); $('#trick').innerHTML = ''; } gest(errMsg(e)); layout(true); paint(); });
  return true;
}
function confirmIllegal(msg, go) { sheet(`<h2>Coup non réglementaire</h2><p>${esc(msg)}</p><div class=acts><button class=b data-a="shx">Changer de carte</button><button class="b p" id=forcego>Jouer quand même</button></div>`); $('#forcego').onclick = () => { closeSheet(); go(); }; }

/* ================= vues → animations ================= */
const D = () => G.D;
function setView(v) {
  const g = G; if (!g) return;
  if (!v) { g.V = null; g.seen = 0; return; }
  const resync = !g.V || v.epoch !== g.epoch || v.seq < g.seen;
  if (resync && g.V && v.lastUndo && v.lastUndo.epoch === v.epoch) toast(`${nameOf(v.lastUndo.p)} a annulé son dernier coup`);
  if (g.tAct) { g.lats.push(performance.now() - g.tAct); g.lats = g.lats.slice(-8); g.tAct = 0; }
  g.V = v; g.posting = 0; notifyTurn(v);
  if (resync) g.opt = null;
  if (resync) { g.epoch = v.epoch; g.seen = v.seq; syncD(); $('#trick') && ($('#trick').innerHTML = ''); return; }
  anim();
}
function syncD() {
  const v = G.V, d = G.D; if (!v) return;
  d.counts = v.counts.slice(); d.trick = v.table.map(x => ({ p: x.p, c: x.c }));
  d.bids = {}; if (['bid', 'coinche', 'surco'].includes(v.phase)) for (const x of v.bid.log) d.bids[x.p] = logH(x);
  const h = seated() ? v.hand : []; d.hand = d.hand.filter(c => h.includes(c)); const fresh = h.filter(c => !d.hand.includes(c)); if (fresh.length) { d.hand.push(...fresh); sortIds(d.hand, v.trump); }
  if (v.lastTrick == null) d.last = [null, null, null, null];
  if (G.opt) { if (v.hand.includes(G.opt.c)) { d.hand = d.hand.filter(c => c !== G.opt.c); if (!d.trick.some(x => x.c === G.opt.c)) d.trick.push({ p: mySeat(), c: G.opt.c }); } else G.opt = null; }
}
async function anim() {
  const g = G; if (!g || g.animating) { if (g) g.animAgain = true; return; } g.animating = true;
  try {
    for (let k = 0; k < 50; k++) {
      g.animAgain = false; const v = g.V; if (!v) break;
      const evs = v.events.filter(e => e.n > g.seen); if (!evs.length) break;
      if (g.seen && evs[0].n > g.seen + 1) { g.seen = v.seq; syncD(); $('#trick').innerHTML = ''; break; }
      for (let i = 0; i < evs.length; i++) { if (G !== g) return; g.seen = evs[i].n; try { await onEvent(evs[i], v, evs.slice(i + 1)); } catch (x) { console.error(x); } }
    }
  } finally { g.animating = false; }
  if (G !== g) return; syncD(); paint(); if (g.animAgain) anim();
}
const animOK = () => G && G.tab === 'jeu' && !document.hidden && !$('#game').hidden;
function nameOf(p) { const s = seatK(p); if (s.k === 'ai') return s.name; const m = G.M.members.find(x => x.id === s.mid); return m ? m.name : '?'; }
function avOf(p) { const s = seatK(p); if (s.k === 'ai') return avHTML(s.av || [0, 0], true); const m = G.M.members.find(x => x.id === s.mid); return avHTML(m ? m.av : 'b:0'); }
function seatOfMember(mid) { const s = G.M.seats || []; for (let i = 0; i < 4; i++) if (s[i] && s[i].k === 'h' && s[i].mid === mid) return i; return -1; }
function logSys(t) { G.log.push({ k: 'sys', t, at: Date.now() }); if (G.log.length > 150) G.log.splice(0, 30); chatR(); }

async function onEvent(e, v, later) {
  const A = animOK(), d = G.D;
  switch (e.t) {
    case 'shuffle': if (A) { stOpen(`${nameOf(e.p)} mélange`); await (e.m === 'ov' ? overhand() : faro()); } break;
    case 'cut': if (A) { stOpen(`${nameOf(e.p)} coupe`); await cutAnim(e.k); } break;
    case 'deal': {
      if (A) { stOpen(`${nameOf(e.p)} distribue`); await sleep(250); } stClose();
      const mine = later.filter(x => x.t === 'card' && x.p === mySeat()).map(x => x.c);
      await dealAnim(e, seated() ? [...v.hand, ...mine] : []); logSys(`Manche ${v.round} : ${nameOf(e.p)} a distribué.`); break;
    }
    case 'bid': d.bids[e.p] = bidH(e.v, e.s); paintSeats(); paintBidlog(); logSys(`${nameOf(e.p)} : ${bidT(e.v, e.s)}`); if (A) { snap(); await sleep(220); } break;
    case 'pass': d.bids[e.p] = 'Passe'; paintSeats(); paintBidlog(); if (A) await sleep(140); break;
    case 'coinche': d.bids[e.p] = 'Coinche !'; paintSeats(); paintBidlog(); fistR(); logSys(`${nameOf(e.p)} coinche ${e.v ? bidT(e.v, e.s) + ' ' : ''}!`); if (A) await slam('coinche', `${esc(nameOf(e.p))} coinche${e.v ? ' ' + esc(bidT(e.v, e.s)) : ''}`); else buzz(40); break;
    case 'surcoinche': d.bids[e.p] = 'Surcoinche !'; paintSeats(); paintBidlog(); fistR(); logSys(`${nameOf(e.p)} surcoinche !`); if (A) await slam('surcoinche', `${esc(nameOf(e.p))} surcoinche`); else buzz(60); break;
    case 'play-start': { const b = v.bid; d.bids = {}; logSys(`Contrat : ${bidT(b.value, b.suit)} par ${nameOf(b.by)}${mult(b)}.`); sortIds(d.hand, v.trump); if (A) { paintSeats(); paintBidlog(); layout(true); toast(`${nameOf(b.by)} joue ${bidT(b.value, b.suit)}${mult(b)}`); await sleep(500); } break; }
    case 'declare': logSys(`${nameOf(e.p)} annonce ${e.labels.join(', ')} (${e.pts}).`); bubble(e.p, e.labels.join(', ')); if (A) await sleep(700); break;
    case 'belote': logSys(`${nameOf(e.p)} : belote !`); bubble(e.p, 'Belote !', true); if (A) await sleep(700); break;
    case 'card': await cardAnim(e.p, e.c); d.last[e.p] = e.c; break;
    case 'trick': await gatherAnim(e.w); break;
    case 'redeal': logSys('Tout le monde a passé : on redistribue.'); toast('Tout le monde passe : nouvelle donne'); d.bids = {}; d.counts = [0, 0, 0, 0]; d.hand = []; d.trick = []; stClose(); paint(); if (A) await sleep(900); break;
    case 'end': d.trick = []; d.counts = [0, 0, 0, 0]; d.hand = []; endNews(v); if (A) await sleep(500); break;
  }
}

/* ================= coquille de l'écran ================= */
function renderShell() {
  $('#game').innerHTML = `<header class="gh${isGuest() ? ' guest' : ''}">${isGuest() ? '' : `<button class=ic data-a="home" aria-label="Retour à mes parties">${icon(IC.back, 24)}</button>`}
   <div class=t><b id=gtitle></b><small id=gsub></small></div><span id=net class=netb hidden>Hors ligne…</span><div class=sc id=gsc></div><button class=ic data-a="qr" aria-label="QR code d’invitation">${icon(IC.qr, 24)}</button></header>
   <div id=vjeu class=tabv><div id=table><div id=world><div id=seats></div><div id=bidlog></div><div id=piles></div><div id=spreads></div><div id=trick></div><div id=status></div></div><div id=chip></div><button id=zoom0 class=zb data-a="zoom0" hidden>1:1</button><div id=stage></div></div>
    <div id=ctl></div><button id=fistb hidden type=button></button><div id=shade></div><div id=hand></div><div id=exphead><b>Ta main</b><span>Touche une carte pour la choisir · glisse vers le bas pour refermer</span></div>
    <button class=fab id=undob data-a="undo" aria-label="Annuler mon dernier coup" hidden>${icon(IC.undo)}<span>Annuler</span></button><div id=gest></div>
    <div id=chatbar hidden><button class=cbt data-a="chatopen" aria-label="Ouvrir la discussion">${icon(IC.chat, 18)}<span class=cbl></span><i class=bdg hidden></i></button><button class=cbv data-a="voice" aria-label="Audio" hidden></button></div>
    <div id=chatd hidden><div class=cdh><b>Discussion</b><button class=ic data-a="chatclose" aria-label="Refermer la discussion">${icon(IC.down, 22)}</button></div><div class="msgs cmsgs"></div><div class=cmp><div class=qk>${qkH()}</div><div class=row><label for=msgin2 class=sr>Message</label><input type=text id=msgin2 maxlength="300" placeholder="Écrire à la table…" enterkeyhint="send"><button class=send data-a="send" data-k="msgin2" aria-label="Envoyer">${icon(IC.send, 20)}</button></div></div></div></div>
   <div id=vscores class=tabv hidden></div><div id=vjoueurs class=tabv hidden></div><div id=vdisc class=tabv hidden></div><div id=vparams class=tabv hidden></div><nav class=bn id=bn aria-label="Menu de la partie"></nav><div id=gpop hidden></div>`;
  $('#msgin2').addEventListener('keydown', e => { if (e.key === 'Enter') sendMsg($('#msgin2').value, 'msgin2'); });
  $('#vjeu').addEventListener('pointerdown', down);
  applyBack();
}
export function showTab() {
  if (!G) return; for (const k of ['jeu', 'scores', 'joueurs', 'disc', 'params']) $('#v' + k).hidden = G.tab !== k; if (G.tab !== 'disc') vgridClose();
  if (G.tab === 'disc') G.unread = 0; chatR();
  if (G.tab === 'jeu') { $('#trick').innerHTML = ''; syncD(); paint(); requestAnimationFrame(() => layout(false)); } else tabR();
  tabsR();
}
export function setTab(k) { if (!G) return; G.tab = k; showTab(); }
function render() { if (!G) return; header(); if (G.tab === 'jeu') { if (!G.animating) paint(); chatR(); } else tabR(); tabsR(); }
function header() {
  const M = G.M, v = G.V, me = team(mySeat()), sc = v ? v.scores : (M.pub && M.pub.scores) || [0, 0];
  $('#gtitle').textContent = M.meta ? M.meta.title : 'Partie';
  $('#gsub').textContent = M.status === 'lobby' ? 'Salon d’attente' : v ? `Manche ${v.round} · en ${v.opts.target}${M.meta && M.meta.match > 1 ? ` · partie n°${M.meta.match}` : ''}` : 'Préparation…';
  $('#gsc').innerHTML = `<span>Nous ${sc[me] || 0}</span><span>Eux ${sc[1 - me] || 0}</span>`;
}
function tabsR() {
  const T = [['jeu', 'Jeu', IC.cards], ['scores', 'Scores', IC.scores], ['joueurs', 'Joueurs', IC.users], ['disc', 'Discussion', IC.chat], ['params', 'Réglages', IC.gear]];
  $('#bn').innerHTML = T.map(([k, l, ic]) => `<button class="${G.tab === k ? 'on' : ''}" data-a="tab" data-k="${k}">${icon(ic, 24)}<span>${l}</span>${k === 'disc' && G.unread && G.tab !== 'disc' ? `<i class=bdg>${G.unread}</i>` : ''}${k === 'joueurs' && G.M.status === 'lobby' ? '<i class="bdg dot"></i>' : ''}</button>`).join('');
}

/* ================= tapis ================= */
const SCR = [[50, 89], [87, 43], [50, 12], [13, 43]], SLOT = [[0, 52], [58, 0], [0, -52], [-58, 0]], FANT = [null, 'translate(-30px,0) rotate(-90deg)', 'translate(0,30px) rotate(180deg)', 'translate(30px,0) rotate(90deg)'];
function scr(p) { const rel = (p - mySeat() + 4) & 3; if (rel === 0 || rel === 2) return rel; const ccw = opts().dir !== 'cw'; return rel === 1 ? (ccw ? 1 : 3) : (ccw ? 3 : 1); }
const seatEl = p => $(`.seat[data-p="${p}"]`);
function fanH(n) { const st = Math.min(60 / Math.max(n - 1, 1), 9); return Array.from({ length: n }, (_, i) => `<i style="transform:rotate(${((i - (n - 1) / 2) * st).toFixed(1)}deg)"></i>`).join(''); }
function liveTurn() { const v = G.V; if (!v || G.animating) return null; return ['bid', 'play', 'coinche', 'surco'].includes(v.phase) ? v.turn : null; }
function paintSeats() {
  if (!G || !$('#seats')) return; const v = G.V, d = G.D, tu = liveTurn(), box = $('#seats');
  for (const p of [0, 1, 2, 3]) {
    const s = scr(p), k = seatK(p), mem = k.k === 'h' ? G.M.members.find(m => m.id === k.mid) : null, on = k.k === 'h' ? !!(mem && mem.online) : true;
    let el = box.querySelector(`.seat[data-p="${p}"]`); if (!el) { el = document.createElement('div'); el.dataset.p = p; box.appendChild(el); }
    const avk = k.k === 'ai' ? 'ai' + (k.av || []).join() : mem ? mem.av.length + mem.av.slice(-24) : '';
    const key = [s, nameOf(p), k.k, v && v.dealer === p, avk].join('|');
    if (el.dataset.k !== key) { el.dataset.k = key; el.dataset.b = ''; el.dataset.n = '';
      el.innerHTML = `${s ? `<div class=fan style="transform:${FANT[s]}"></div>` : ''}<div class=av>${avOf(p)}${v && v.dealer === p ? '<i class=dl title="Donneur">D</i>' : ''}${k.k === 'ai' ? '<i class=aib title="IA">IA</i>' : ''}</div><small>${esc(nameOf(p))}</small>`; }
    el.className = `seat s${s}${tu === p ? ' turn' : ''}${on ? '' : ' off'}`; el.style.left = SCR[s][0] + '%'; el.style.top = SCR[s][1] + '%';
    const f = el.querySelector('.fan'); if (f && el.dataset.n !== String(d.counts[p])) { el.dataset.n = d.counts[p]; f.innerHTML = fanH(d.counts[p]); }
    const b = d.bids[p] || ''; if (el.dataset.b !== b) { el.dataset.b = b; const old = el.querySelector('.bub.pb'); if (old) old.remove();
      if (b) { const be = document.createElement('div'); be.className = `bub pb${s === 2 ? ' lo' : ''}${/coinche/i.test(b) ? ' hot' : ''}`; be.innerHTML = b; el.appendChild(be); } }
  }
  paintVideos();
}
function paintCount(p) { const s = seatEl(p); if (!s) return; const f = s.querySelector('.fan'); if (f) { s.dataset.n = G.D.counts[p]; f.innerHTML = fanH(G.D.counts[p]); } }
function paintBidlog() {
  const el = $('#bidlog'); if (!el) return; const v = G.V;
  if (!v || !['bid', 'coinche', 'surco'].includes(v.phase) || !v.bid.log.length) { el.innerHTML = ''; el.dataset.h = ''; return; }
  const L = v.bid.log.slice(-6);
  const h = `<div class=blh>Enchères</div>` + L.map((x, i) => `<div class="bl${i === L.length - 1 ? ' last' : ''}"><span>${esc(nameOf(x.p))}</span><b>${logH(x)}</b></div>`).join('') + (v.bid.coinched && !v.bid.log.some(x => x.t === 'coinche') ? `<div class="bl last hot"><b>Coinché${v.bid.surcoinched ? ', surcoinché' : ''}</b></div>` : '');
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}
function paintPiles() {
  const el = $('#piles'); if (!el) return; const v = G.V; if (!v || v.phase !== 'play') { el.innerHTML = ''; return; }
  const me = team(mySeat()), lt = v.lastTrick, can = v.phase === 'play' && lt && !G.animating;
  el.innerHTML = [me, 1 - me].map((t, i) => { const n = v.ntr[t], show = can && team(lt.w) === t;
    return `<button class="pile p${i}${show ? ' can' : ''}" data-a="pile" data-t="${t}" aria-label="${i ? 'Plis de l’équipe adverse' : 'Nos plis'}${show ? ' : voir le dernier pli' : ''}">${Array.from({ length: Math.min(n, 8) }, (_, k) => `<i style="transform:translate(${k * 1.6}px,${-k * 1.6}px) rotate(${(k * 7 % 9) - 4}deg)"></i>`).join('')}<span>${i ? 'Eux' : 'Nous'} · ${n}</span>${show ? '<em>dernier pli</em>' : ''}</button>`; }).join('');
}
function showLastTrick(t) {
  const v = G.V, lt = v && v.lastTrick; if (!lt) return;
  if (team(lt.w) !== t) { gest('Le dernier pli est dans l’autre pile'); return; }
  $$('.ltv').forEach(x => x.remove());
  const f = document.createElement('div'); f.className = 'ltv';
  f.innerHTML = `<div class=ltin>${lt.cards.map(x => { const s = scr(x.p); return `<div class="bc${x.p === lt.w ? ' win' : ''}" style="transform:translate(${SLOT[s][0]}px,${SLOT[s][1]}px)">${cardHTML(x.c)}</div>`; }).join('')}</div><div class=ltw>Dernier pli · gagné par ${esc(nameOf(lt.w))}</div>`;
  /* au-dessus de tout, y compris des cartes jouées pendant qu'on regarde (elles volent dans la page) */
  const r = $('#table').getBoundingClientRect(); f.classList.add('top'); Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.appendChild(f); buzz(); const close = () => f.remove(); f.onclick = close; setTimeout(close, 4000);
}
function paint() {
  if (!G || !$('#table')) return; const v = G.V, M = G.M;
  header(); $('#table').className = 'felt-' + feltOf();
  paintSeats(); paintBidlog(); paintPiles(); paintSpreads();
  $('#chip').innerHTML = v && v.trump && v.bid.by != null && !['bid', 'prep'].includes(v.phase) ? `${bidH(v.bid.value, v.bid.suit)} · ${esc(nameOf(v.bid.by))}${mult(v.bid)}` : '';
  if (!$('#trick').children.length && G.D.trick.length) G.D.trick.forEach(x => slotEl(x.c, x.p));
  const tu = liveTurn(); let st = '';
  if (M.status === 'lobby') st = 'En attente du lancement'; else if (!v) st = 'La partie va commencer…';
  else if (tu != null && tu !== mySeat() && v.phase !== 'prep') st = isAI(tu) ? `${nameOf(tu)} réfléchit…` : `À ${nameOf(tu)} de jouer`;
  else if (v.phase === 'prep' && !G.animating) { const L = v.legal; st = seated() && (L.shuffle || L.cut || L.deal) ? '' : `${nameOf(v.prep && v.prep.cut ? v.dealer : (v.needShuf && !v.prep.shuffled ? v.dealer : v.cutter))} prépare les cartes…`; }
  $('#status').textContent = st;
  $('#undob').hidden = !(v && seated() && v.undoBy === mySeat() && !G.animating);
  ctlR(); handR();
}

/* ================= panneau d'action ================= */
function fistR() {
  const f = $('#fistb'); if (!f) return; const v = G.V, L = v && v.legal || {};
  const on = v && seated() && G.tab === 'jeu' && !G.chatOpen && ((v.phase === 'bid' && L.coinche && !L.bid) || (v.phase === 'surco' && L.surcoinche));
  if (!on) { f.hidden = true; return; }
  const sur = v.phase === 'surco', k = sur ? 'sur' : 'co';
  if (f.dataset.a !== k) { f.dataset.a = k; f.className = sur ? 'sur' : ''; f.setAttribute('aria-label', sur ? 'Surcoincher' : 'Coincher'); f.innerHTML = `<span class=fb>${fistSVG()}</span><span class=fl>${sur ? 'Tu surcoinches ?' : 'Tu coinches ?'}</span>`; }
  f.hidden = false;
}
function ctlR() {
  const el = $('#ctl'); if (!el) return; const v = G.V, M = G.M; let h = '';
  if (M.status === 'lobby') h = M.meta && isAdmin() ? `<div class=hd><b>Tout le monde est là ?</b></div><div class=m>Les places libres sont tenues par des IA ; un ami peut les prendre à tout moment avec le QR code (onglet Joueurs).</div><div class=acts><button class=b data-a="tab" data-k="joueurs">Inviter</button><button class="b p" data-a="start">Lancer la partie</button></div>` : `<div class=hd><b>Salon d’attente</b></div><div class=m>L’organisateur va lancer la partie.</div>`;
  else if (!seated() && G.myReq) h = `<div class=hd><b>En attente de l’organisateur…</b></div><div class=m>Ta demande pour prendre la place de ${esc(nameOf(G.myReq.seat))} lui a été envoyée.</div>`;
  else if (!seated() && v) h = `<div class=hd><b>Tu regardes la partie</b></div><div class=acts><button class="b p" data-a="tab" data-k="joueurs">Prendre une place</button></div>`;
  else if (v && !G.animating) {
    const L = v.legal || {}, b = v.bid;
    if (v.phase === 'prep') {
      if (L.shuffle) h = `<div class=hd><b>Tu donnes : mélange le paquet</b></div><div class=acts><button class=b data-a="shuf" data-v="rf">Mélange américain</button><button class=b data-a="shuf" data-v="ov">À la française</button></div>`;
      else if (L.cut) h = `<div class=hd><b>${esc(nameOf(v.dealer))} donne : coupe le paquet</b><span class=m>pose le doigt sur la tranche</span></div>
        <div class=cutrow><div id=cutdeck class=cdeck role=slider tabindex=0 aria-label="Endroit de la coupe : glisse le doigt sur la tranche, relâche pour couper" aria-valuemin="4" aria-valuemax="28" aria-valuenow="${G.cutK}" aria-valuetext="${G.cutK} cartes">${deckH()}</div>
        <div class=cuttip>Glisse de haut en bas pour choisir où couper.<br>La coupe se fait quand tu relâches.</div></div>
        <div class=acts><button class=b data-a="cutrand">Au hasard</button></div>`;
      else if (L.deal) h = `<div class=hd><b>Distribue les cartes</b><span class=m>par paquets</span></div><div class=acts>${(L.patterns || [[3, 2, 3]]).map((p, i) => `<button class="b${i ? '' : ' p'}" data-a="deal" data-v="${i}">${p.join('-')}</button>`).join('')}</div>`;
    } else if (v.phase === 'bid' && L.bid) {
      const vs = L.bid.values; if (G.bv == null || !vs.includes(G.bv)) G.bv = vs[0];
      const hist = b.log.length ? `<div class=bhist>${b.log.map((x, i) => `<span class="${i === b.log.length - 1 ? 'last' : ''}">${esc(nameOf(x.p))} <b>${logH(x)}</b></span>`).join('')}</div>` : '<div class=m style="margin-bottom:6px">Tu parles en premier.</div>';
      const mk = v.round + ':' + b.log.length, mini = G.bidMin === mk, tog = `<button class="ic ctlmin" data-a="ctlmin" data-v="${mk}" aria-label="${mini ? 'Afficher le panneau d’enchère' : 'Réduire pour voir la table'}" aria-expanded="${!mini}">${icon(IC.up, 20)}</button>`;
      if (mini) h = `<div class="hd mini" data-a="ctlmin" data-v="${mk}"><b>Ton enchère</b>${b.by != null ? `<span class=m>à battre : ${bidH(b.value, b.suit)}</span>` : '<span class=m>tu parles en premier</span>'}${tog}</div>`;
      else h = `<div class=hd><b>Ton enchère</b>${b.by != null ? `<span class=m>à battre : ${bidH(b.value, b.suit)}</span>` : ''}${tog}</div>${hist}
       <div class=vals>${vs.map(x => `<button class="${G.bv === x ? 'on' : ''}" data-a="bv" data-v="${x}">${x === 250 ? 'Capot' : x}</button>`).join('')}</div>
       <div class=suits>${L.bid.suits.map(s => `<button class="${isRed(s) ? 'r' : ''}${s.length > 1 ? ' t' : ''}${G.bs === s ? ' on' : ''}" data-a="bs" data-v="${s}" aria-label="${SUITN[s]}">${s.length > 1 ? s : SYM[s] + VS}</button>`).join('')}</div>
       ${L.coinche ? `<button class="b w fistin" data-a="co">${fistSVG()}<span>Tu coinches ? <b>Coinche !</b></span></button>` : ''}
       <div class=acts><button class=b data-a="bpass">Passe</button><button class="b p" data-a="bgo" ${G.bs && vs.length ? '' : 'disabled'} style="flex:1.4">${G.bs ? `Annoncer ${bidT(G.bv, G.bs)}` : 'Choisis une couleur'}</button></div>`;
    } else if (v.phase === 'coinche' && L.coinche) h = `<div class=hd><b>${esc(nameOf(b.by))} a pris ${bidH(b.value, b.suit)}</b></div><div class=m>Tu penses qu’ils vont chuter ? Coincher double les points.</div><div class=acts><button class=b data-a="noco">Laisser passer</button><button class="b p dd" data-a="co">Coinche !</button></div>`;
    else if (v.phase === 'surco' && L.surcoinche) h = `<div class=hd><b>On vous a coinchés !</b></div><div class=m>${esc(nameOf(b.by))} a pris ${bidH(b.value, b.suit)}. Surcoincher quadruple les points.</div><div class=acts><button class=b data-a="nosur">Non</button><button class="b p dd" data-a="sur">Surcoinche !</button></div>`;
    else if (v.phase === 'play' && L.declare && G.declDone !== v.round) h = `<div class=hd><b>Annonces</b></div><div class=m>${L.declare.map(x => `${esc(x.label)} (${x.pts})`).join(' · ')}</div><div class=acts><button class=b data-a="decl" data-v="0">Ne rien annoncer</button><button class="b p" data-a="decl" data-v="1">Annoncer</button></div>`;
    else if (v.phase === 'end' || v.phase === 'over') h = endPanel(v);
  }
  el.classList.toggle('mini', !!(v && v.phase === 'bid' && v.bid && G.bidMin === v.round + ':' + v.bid.log.length));
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } el.classList.toggle('wait', !!(G.posting && !G.H)); const fb = h ? `calc(var(--handh) + ${el.offsetHeight + 16}px)` : ''; $('#undob').style.bottom = fb;
  fistR(); const f = $('#fistb'); if (f) f.style.bottom = `calc(var(--handh) + ${(h ? el.offsetHeight : 0) + 16}px)`;
  cutBind();
}
const isAdmin = () => { const m = G && G.M.members.find(x => x.id === G.M.me); return !!(m && m.role === 'admin'); };

/* ================= animations (héritage jeu2cartes) ================= */
let tt2; function gest(t) { const e = $('#gest'); if (!e) return toast(t); e.textContent = t; e.classList.add('on'); clearTimeout(tt2); tt2 = setTimeout(() => e.classList.remove('on'), 1600); }
function banner(t) { if (!animOK()) return; const e = document.createElement('div'); e.className = 'banner'; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 1350); }
function bubble(p, txt, hot, chat) { if (p < 0 || !animOK()) return; const s = seatEl(p); if (!s) return; s.querySelectorAll('.bub.tmp.chat').forEach(x => x.remove()); const b = document.createElement('div'); b.className = 'bub tmp' + (scr(p) === 2 ? ' lo' : '') + (hot ? ' hot' : '') + (chat ? ' chat' : ''); b.textContent = txt; s.appendChild(b); setTimeout(() => b.remove(), chat ? 5200 : 2200); }
const ctr = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
function fly(from, to, html, rot = 0, w0 = 56, w1 = w0, dur = 420) {
  return new Promise(res => { const f = document.createElement('div'); f.className = 'fly'; f.style.width = w0 + 'px'; f.style.height = w0 * 1.44 + 'px'; f.style.fontSize = w0 * .24 + 'px'; f.innerHTML = html;
    const T = q => `translate(${q.x - w0 / 2}px,${q.y - w0 * .72}px)`; f.style.transform = T(from); f.style.transition = `transform ${dur}ms cubic-bezier(.3,.8,.4,1)`; document.body.appendChild(f);
    requestAnimationFrame(() => requestAnimationFrame(() => f.style.transform = `${T(to)} rotate(${rot}deg) scale(${w1 / w0})`)); setTimeout(() => { f.remove(); res(); }, dur + 40); });
}
const backHTML = n => `<div class=back style="${n > 1 ? 'box-shadow:inset 0 0 0 .22em #fff,2px 2px 0 #fff,3px 3px 2px #0005' : ''}"></div>`;
const T3 = (x, y, z, r = 0) => `translate3d(${x}px,${y}px,${z}px) rotateZ(${r}deg)`; let SL, PS, OR; const NL = 12, ZS = 3;
function stOpen(msg) { const s = $('#stage'); if (!s.classList.contains('on')) { s.innerHTML = `<div class=scn>${'<div class=sl></div>'.repeat(NL)}</div><p></p>`; s.classList.add('on'); SL = [...s.querySelectorAll('.sl')]; OR = SL.map((_, i) => i); PS = SL.map((_, i) => T3(0, 0, i * ZS)); SL.forEach((e, i) => e.style.transform = PS[i]); } s.querySelector('p').textContent = msg; }
function stClose() { const s = $('#stage'); if (s) { s.classList.remove('on'); s.innerHTML = ''; } }
function an(i, keys, d, dl = 0) { const fr = [{ transform: PS[i] }, ...keys.map(k => ({ transform: k }))]; PS[i] = keys[keys.length - 1]; SL[i].animate(fr, { duration: d, delay: dl, fill: 'forwards', easing: 'ease-in-out' }); }
async function faro() { const h = NL / 2, A = OR.slice(0, h), B = OR.slice(h); A.forEach((l, k) => an(l, [T3(-78, 0, k * ZS, -4)], 450)); B.forEach((l, k) => an(l, [T3(78, 0, k * ZS, 4)], 450)); await sleep(600);
  const no = []; for (let k = 0; k < h; k++) { no.push(A[k]); no.push(B[k]); } no.forEach((l, pos) => { const sd = pos % 2 ? 1 : -1; an(l, [T3(sd * 34, 0, pos * ZS + 18, sd * 2), T3(0, 0, pos * ZS)], 420, pos * 70); }); await sleep(NL * 70 + 520);
  no.forEach((l, pos) => an(l, [T3(0, -14, pos * ZS + 16), T3(0, 0, pos * ZS)], 400, pos * 45)); await sleep(NL * 45 + 480); OR = no; }
async function overhand() { let top = NL; const left = []; for (const g of [4, 3, 2, 3]) { const ids = OR.slice(top - g, top); ids.forEach((l, k) => an(l, [T3(0, 0, top * ZS + 40), T3(-125, -6, (left.length + k) * ZS + 40, -6), T3(-125, 0, (left.length + k) * ZS, -6)], 560)); left.push(...ids); top -= g; await sleep(680); }
  left.forEach((l, k) => an(l, [T3(-125, 0, k * ZS + 20, -3), T3(0, 0, k * ZS)], 520)); await sleep(700); OR = left; }
/* ---------- 1.7 : couper en touchant la tranche du paquet ---------- */
const DECKN = 32, SLH = 9;
/* petit paquet en 3D dans le panneau (même rendu que celui du tapis) */
const deckH = () => `<div class=cdscn>${Array.from({ length: 10 }, (_, i) => `<div class=cdl style="transform:translateZ(${i * 2.2}px)"></div>`).join('')}</div>`;
/* vue zoomée de l'angle du paquet : 32 tranches, la face du dessus en perspective */
const edgeH = k => `<div class="cdface${k ? ' lift' : ''}"></div>${Array.from({ length: DECKN }, (_, i) => `<i class="${i < k ? 'lift' : ''}"></i>`).join('')}`;
function cutBind() {
  const d = $('#cutdeck'); if (!d || d.dataset.b) return; d.dataset.b = 1;
  let z = null, k = 0;
  const paintK = () => { z.querySelectorAll('.cdedge i').forEach((x, i) => x.classList.toggle('lift', i < k)); z.querySelector('.cdface').classList.toggle('lift', k > 0); z.querySelector('.cdlab').textContent = `${k} carte${k > 1 ? 's' : ''} au-dessus`; };
  const setK = nk => { nk = Math.max(4, Math.min(28, nk)); if (nk === k) return; k = nk; paintK(); if (navigator.vibrate) try { navigator.vibrate(4); } catch (e) {} };
  const fromY = y => { const ed = z.querySelector('.cdedge'), r = ed.getBoundingClientRect(); return Math.round((y - r.top - SLH / 2) / SLH + .5); };
  d.addEventListener('pointerdown', e => {
    if (z || G.animating) return; e.preventDefault(); try { d.setPointerCapture(e.pointerId); } catch (er) {}
    const r = d.getBoundingClientRect(), k0 = Math.max(4, Math.min(28, Math.round((e.clientY - r.top) / r.height * DECKN)));
    const H = DECKN * SLH, top = Math.max(70, Math.min(innerHeight - H - 40, e.clientY - k0 * SLH));
    z = document.createElement('div'); z.id = 'cutz';
    z.innerHTML = `<div class=cdwrap style="top:${top}px"><div class=cdedge>${edgeH(0)}</div></div><div class=cdlab style="top:${e.clientY}px"></div><p class=cdhelp>Monte ou descends le doigt, relâche pour couper</p>`;
    document.body.appendChild(z);
    /* zoom depuis le petit paquet jusqu'à la vue de l'angle */
    const w = z.querySelector('.cdwrap'), wr = w.getBoundingClientRect(), sc = r.height / wr.height;
    w.style.transform = `translate(${r.right - wr.right}px,${r.top - wr.top}px) scale(${sc})`; w.style.opacity = '.3';
    void w.offsetWidth; z.classList.add('on'); w.style.transform = ''; w.style.opacity = '';
    k = 0; setK(k0);
  });
  d.addEventListener('pointermove', e => { if (!z) return; z.querySelector('.cdlab').style.top = e.clientY + 'px'; setK(fromY(e.clientY)); });
  const end = ok => { if (!z) return; const zz = z; z = null; zz.classList.remove('on'); setTimeout(() => zz.remove(), 220);
    if (ok) { G.cutK = k; act({ t: 'cut', k }); } };
  d.addEventListener('pointerup', () => end(true)); d.addEventListener('pointercancel', () => end(false));
  /* clavier : flèches pour choisir, Entrée pour couper */
  d.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); G.cutK = Math.max(4, Math.min(28, G.cutK + (e.key === 'ArrowDown' ? 1 : -1))); d.setAttribute('aria-valuenow', G.cutK); d.setAttribute('aria-valuetext', G.cutK + ' cartes'); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act({ t: 'cut', k: G.cutK }); }
  });
}
async function cutAnim(k) { const j = Math.max(1, Math.min(NL - 1, Math.round(k / 32 * NL))), n = NL - j, bot = OR.slice(0, n), tp = OR.slice(n);
  tp.forEach((l, i) => an(l, [T3(0, 0, (n + i) * ZS + 45), T3(112, 10, (n + i) * ZS + 45, 5), T3(112, 10, i * ZS, 5)], 900)); await sleep(1000);
  bot.forEach((l, i) => an(l, [T3(0, 0, i * ZS + j * ZS + 55), T3(112, 10, i * ZS + j * ZS + 55, 5), T3(112, 10, (j + i) * ZS, 5)], 1000)); await sleep(1100);
  [...tp, ...bot].forEach((l, q) => an(l, [T3(0, 0, q * ZS)], 600)); await sleep(700); }
async function dealAnim(e, myHand) {
  const v = G.V, d = G.D, pat = e.pat || [3, 2, 3], per = 8, got = [0, 0, 0, 0], A = animOK(); d.counts = [0, 0, 0, 0]; d.hand = []; d.trick = []; d.last = [null, null, null, null]; paint();
  const flights = [], from = ctr($('#trick')), vr = $('#vjeu').getBoundingClientRect(); let r = 0;
  while (got.some(x => x < per)) { const sz = pat[r++ % pat.length]; for (let j = 1; j <= 4; j++) { const p = (v.dealer + j) & 3, n = Math.min(sz, per - got[p]); if (!n) continue; got[p] += n;
    if (A) { const to = p === mySeat() && seated() ? { x: vr.left + vr.width / 2, y: vr.bottom - 60 } : ctr(seatEl(p).querySelector('.av')); flights.push(fly(from, to, backHTML(n), RN(30) - 15, 40, p === mySeat() ? 60 : 26, 380).then(() => { d.counts[p] += n; if (G && G.D === d) paintCount(p); })); await sleep(100); } else d.counts[p] += n; } }
  await Promise.all(flights); d.counts = [8, 8, 8, 8]; d.hand = myHand.slice(); sortIds(d.hand, null); paint(); if (A) { snap(); await sleep(200); }
}
function slotEl(c, p) { const s = scr(p), e = document.createElement('div'); e.className = 'bc'; e.innerHTML = cardHTML(c); e.style.transform = `translate(${SLOT[s][0]}px,${SLOT[s][1]}px) rotate(${(c * 37 % 22) - 11}deg)`; $('#trick').appendChild(e); return e; }
async function cardAnim(p, c) {
  const A = animOK(), d = G.D;
  if (p === mySeat() && G.opt && G.opt.c === c) { G.opt = null; d.last[p] = c; d.counts[p] = d.hand.length; return; }
  d.trick.push({ p, c });
  if (p === mySeat() && seated()) {
    const i = d.hand.indexOf(c), he = $(`#hand .hc[data-c="${c}"]`); if (i >= 0) d.hand.splice(i, 1); if (G.sel === c) G.sel = null;
    if (A && he) { const r = he.getBoundingClientRect(); he.remove(); layout(true); const s = slotEl(c, p); s.style.visibility = 'hidden'; const sr = s.getBoundingClientRect(); buzz(10); await fly({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2 }, cardHTML(c), 0, r.width, sr.width, 380); s.style.visibility = ''; snap(); }
    else { if (he) he.remove(); layout(true); slotEl(c, p); }
    d.counts[p] = d.hand.length; paintSeats(); return;
  }
  d.counts[p] = Math.max(0, d.counts[p] - 1); paintCount(p);
  if (A) { const av = ctr(seatEl(p).querySelector('.av')), s = slotEl(c, p); s.style.visibility = 'hidden'; const sr = s.getBoundingClientRect(); await fly(av, { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2 }, cardHTML(c), 0, 40, sr.width, 400); s.style.visibility = ''; snap(); }
  else slotEl(c, p);
}
async function gatherAnim(w) {
  const A = animOK(); if (A) { paintSeats(); await sleep(850); const pile = $(`.pile[data-t="${team(w)}"]`) || seatEl(w).querySelector('.av'), t = ctr(pile);
    [...$('#trick').children].forEach(e => { const r = ctr(e); e.style.transition = 'transform .5s ease-in,opacity .5s'; e.style.transform += ` translate(${(t.x - r.x) / G.zoom.s}px,${(t.y - r.y) / G.zoom.s}px) scale(.3)`; e.style.opacity = '.15'; }); await sleep(520); }
  $('#trick').innerHTML = ''; G.D.trick = []; paintPiles();
}

/* ================= main : éventail ↔ plein écran (gestes de la maquette) ================= */
function sortIds(h, trump) {
  const t = trump, present = SUITS.filter(s => h.some(c => sOf(c) === s)); let rest = present.slice(); const ord = [];
  if (t && SUITS.includes(t) && rest.includes(t)) { ord.push(t); rest = rest.filter(s => s !== t); }
  while (rest.length) { const last = ord[ord.length - 1], nx = rest.find(s => !last || isRed(s) !== isRed(last)) || rest[0]; ord.push(nx); rest = rest.filter(s => s !== nx); }
  const val = c => BEL.order(c, t || 'SA'); h.sort((a, b) => ord.indexOf(sOf(a)) - ord.indexOf(sOf(b)) || val(b) - val(a)); return h;
}
function geo() {
  const V = $('#vjeu'), Wd = V.clientWidth, H = V.clientHeight, n = G.D.hand.length;
  const cw = Math.min(80, Wd / 4.8), ch = cw * 1.44, gap = n > 1 ? Math.min(cw * .6, (Wd - 24 - cw) / (n - 1)) : 0, tot = cw + gap * (n - 1), x0 = (Wd - tot) / 2;
  const top = 64, bot = 30, aw = Wd - 24, ah = H - top - bot; let best = { w: 0 };
  for (let r = 1; r <= 4; r++) { const per = Math.ceil(Math.max(n, 1) / r), w = Math.min(aw / (1 + (per - 1) * .62), ah / (1.44 * (1 + (r - 1) * .74)), 190); if (w > best.w) best = { w, r, per }; }
  const C = [], Ex = [];
  G.D.hand.forEach((c, i) => { const t = i - (n - 1) / 2; C.push({ x: x0 + cw / 2 + i * gap, y: H - ch * .47 + t * t * 1.6, w: cw, rot: t * 3.6 });
    const row = Math.floor(i / best.per), k = i - row * best.per, inRow = Math.min(best.per, n - row * best.per), rw = best.w * (1 + (inRow - 1) * .62), ew = best.w, eh = ew * 1.44, gh = eh * (1 + (best.r - 1) * .74);
    Ex.push({ x: (Wd - rw) / 2 + ew / 2 + k * ew * .62, y: top + (ah - gh) / 2 + eh / 2 + row * eh * .74, w: ew, rot: (k - (inRow - 1) / 2) * 2 }); });
  return { W: Wd, H, cw, ch, C, E: Ex, BW: Math.max(best.w, cw), handh: seated() ? Math.round(ch * .82 + 8) : 12 };
}
function handR() {
  const el = $('#hand'); if (!el) return; const ids = G.D.hand.map(String); [...el.children].forEach(e => { if (!ids.includes(e.dataset.c)) e.remove(); });
  G.D.hand.forEach(c => { if (!el.querySelector(`[data-c="${c}"]`)) { const e = document.createElement('div'); e.className = 'hc'; e.dataset.c = c; e.innerHTML = cardHTML(c); el.appendChild(e); } }); layout(false);
}
const Lp = (a, b, t) => a + (b - a) * t;
function layout(ease) {
  if (!G || !$('#vjeu') || G.tab !== 'jeu') return; const g = geo(), q = clamp(G.p, 0, 1), v = G.V; document.documentElement.style.setProperty('--handh', g.handh + 'px');
  const myTurn = v && v.phase === 'play' && v.turn === mySeat() && !G.animating && seated(), L = myTurn ? v.legal.play : null, dimOn = L && v.opts.rules !== 'free';
  G.D.hand.forEach((c, i) => { const e = $(`#hand .hc[data-c="${c}"]`); if (!e) return; const a = g.C[i], b = g.E[i];
    let x = Lp(a.x, b.x, q), y = Lp(a.y, b.y, q), w = Lp(a.w, b.w, q), r = Lp(a.rot, b.rot, q); if (G.sel === c && q < .5) y -= g.ch * .3 * (1 - q * 2);
    const to = G.throwOff, dx = G.dragX; if (to && to.id === c) { x += to.dx; y += to.dy; w *= 1.1 + (to.ready ? .1 : 0); r = to.dx / 12; }
    if (dx && dx.id === c) { x = dx.x; y = q > .5 || dx.free ? dx.y : Math.min(y - g.ch * .16, dx.y); w *= dx.ready ? 1.16 : 1.05; if (dx.free) r = 0; }
    e.style.width = g.BW + 'px'; e.style.height = g.BW * 1.44 + 'px'; e.style.fontSize = (g.BW * .24) + 'px'; e.classList.toggle('ease', !!ease); e.classList.toggle('sel', G.sel === c);
    e.classList.toggle('ready', !!((to && to.id === c && to.ready) || (dx && dx.id === c && dx.ready))); e.classList.toggle('dim', !!(dimOn && !L.includes(c)));
    e.style.zIndex = (dx && dx.id === c) || (to && to.id === c) ? 99 : i + 1; e.style.transform = `translate(${x - g.BW / 2}px,${y - g.BW * .72}px) rotate(${r}deg) scale(${w / g.BW})`; });
  $('#shade').style.opacity = (q * .88).toFixed(3); $('#shade').style.pointerEvents = q > .02 ? 'auto' : 'none'; $('#exphead').style.opacity = q;
}
function setP(t) { G.p = t; layout(true); }
function playMine(c) {
  const v = G.V, he = $(`#hand .hc[data-c="${c}"]`);
  const nope = m => { G.dragX = null; layout(true); if (he) { he.classList.remove('shake'); void he.offsetWidth; he.classList.add('shake'); } gest(m); };
  if (!v || G.animating || v.phase !== 'play' || v.turn !== mySeat() || G.opt) return nope(v && v.phase === 'play' ? 'Attends ton tour' : 'Ce n’est pas le moment de jouer');
  const L = v.legal.play || [];
  if (!L.includes(c)) { const why = BEL.why({ hands: { [mySeat()]: v.hand }, table: v.table, trump: v.trump }, mySeat(), c);
    if (v.opts.rules === 'enforce') return nope(why);
    if (v.opts.rules === 'warn') { G.dragX = null; layout(true); confirmIllegal(why, () => sendPlay(c, true)); return; } }
  sendPlay(c, v.opts.rules === 'free');
}
/* chez un invité, la carte part tout de suite sur le tapis ; elle revient en main si l'hôte refuse le coup */
function sendPlay(c, force) {
  const v = G.V; G.dragX = null; G.p = 0; if (v.legal.declare && G.declDone !== v.round) G.declDone = v.round;
  if (G.H) { if (act({ t: 'play', c, force }) === false) layout(true); return; }
  if (act({ t: 'play', c, force }) === false) { layout(true); return; }
  G.opt = { c }; const d = G.D, he = $(`#hand .hc[data-c="${c}"]`), i = d.hand.indexOf(c); if (i >= 0) d.hand.splice(i, 1); if (G.sel === c) G.sel = null;
  d.trick.push({ p: mySeat(), c }); const r = he && he.getBoundingClientRect(); if (he) he.remove(); layout(true);
  const sl = slotEl(c, mySeat()); if (r && animOK()) { sl.style.visibility = 'hidden'; const sr = sl.getBoundingClientRect(); buzz(10); fly({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2 }, cardHTML(c), 0, r.width, sr.width, 330).then(() => { sl.style.visibility = ''; snap(); }); }
}
let lastCT = { id: null, t: 0 }, lowerT = null;
function tapCard(id) {
  const now = performance.now(), dbl = lastCT.id === id && now - lastCT.t < 350; lastCT = { id, t: now };
  if (dbl) { clearTimeout(lowerT); lastCT = { id: null, t: 0 }; G.sel = id; playMine(id); return; }
  if (G.sel === id) { playMine(id); return; }
  G.sel = id; buzz(); layout(true);
  if (G.p > .5) { clearTimeout(lowerT); lowerT = setTimeout(() => { if (G && G.sel === id && G.p > .5) { setP(0); gest('Carte choisie'); } }, 340); return; }
  const v = G.V; gest(v && v.phase === 'play' && v.turn === mySeat() ? 'Touche-la encore ou fais-la glisser au centre pour la jouer' : 'Carte choisie (attends ton tour)');
}
function unselect() { if (G.sel == null) return; G.sel = null; layout(true); }
/* Gestes : un doigt sur une carte = la faire glisser (au centre du tapis : jouée ; de côté : changer sa place dans la main) ;
   deux doigts vers le haut = main en grand (vers le bas : la refermer) ; pincer le tapis = zoom ; double toucher le tapis = zoom 1:1 / ×1,8. */
let Gs = null, lastTap = { t: 0 }, two = null; const PT = new Map();
const relP = e => { const r = $('#vjeu').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function zoomApply(ease) { const z = G.zoom, w = $('#world'); if (!w) return; w.style.transition = ease ? 'transform .25s' : 'none'; w.style.transform = `translate(${z.x}px,${z.y}px) scale(${z.s})`; $('#zoom0').hidden = z.s <= 1.01; }
function zoomTo(s, cx, cy) { const z = G.zoom, ns = clamp(s, 1, 2.6); z.x = cx - (cx - z.x) * ns / z.s; z.y = cy - (cy - z.y) * ns / z.s; z.s = ns; clampZoom(); }
function clampZoom() { const z = G.zoom, t = $('#table'); if (z.s <= 1.01) { z.s = 1; z.x = 0; z.y = 0; return; } const w = t.clientWidth, h = t.clientHeight; z.x = clamp(z.x, w - w * z.s, 0); z.y = clamp(z.y, h - h * z.s, 0); }
function dropZone(q, g) {
  if (G.p > .5) return g.E.length && q.y < Math.min(g.E[0].y - g.E[0].w * .72 - 10, 110);
  const t = ctr($('#trick')), R = $('#vjeu').getBoundingClientRect();
  return Math.hypot(q.x - (t.x - R.left), q.y - (t.y - R.top)) < 130 || q.y < g.H - g.handh - g.ch * 1.1;
}
function down(e) {
  if (!G || G.tab !== 'jeu' || e.target.closest('button,input,label,#ctl,.ltv')) return;
  PT.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (PT.size === 2) {
    if (Gs && Gs.kind === 'card') { G.dragX = null; layout(true); } Gs = null;
    const [a, b] = [...PT.values()], r = $('#table').getBoundingClientRect();
    two = { d0: Math.hypot(b.x - a.x, b.y - a.y), y0: (a.y + b.y) / 2, mode: null, s0: G.zoom.s, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, onTable: G.p < .5 && (a.y + b.y) / 2 < r.bottom, done: false }; return;
  }
  if (PT.size > 2) return;
  const card = e.target.closest('.hc');
  if (card) { Gs = { kind: 'card', id: e.pointerId, x0: e.clientX, y0: e.clientY, card: +card.dataset.c, p0: G.p, mode: null }; return; }
  if (G.p > .5) { Gs = { kind: 'exp', id: e.pointerId, x0: e.clientX, y0: e.clientY }; return; }
  if (e.target.closest('#table')) Gs = { kind: 'table', id: e.pointerId, x0: e.clientX, y0: e.clientY, seat: e.target.closest('.seat'), pile: null, moved: false, zx: G.zoom.x, zy: G.zoom.y };
}
function move(e) {
  if (!G) return; if (PT.has(e.pointerId)) PT.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (two && PT.size >= 2) {
    const [a, b] = [...PT.values()], d = Math.hypot(b.x - a.x, b.y - a.y), y = (a.y + b.y) / 2;
    if (!two.mode) { if (two.onTable && Math.abs(d - two.d0) > 28) two.mode = 'pinch'; else if (Math.abs(y - two.y0) > 22 && Math.abs(d - two.d0) < 40) two.mode = 'swipe'; }
    if (two.mode === 'pinch') { zoomTo(two.s0 * d / two.d0, two.cx, two.cy); zoomApply(false); }
    else if (two.mode === 'swipe' && !two.done) { const dy = y - two.y0; if (dy < -45 && G.p < .5 && G.D.hand.length) { two.done = true; setP(1); gest('Ta main en grand'); buzz(); } else if (dy > 45 && G.p > .5) { two.done = true; setP(0); buzz(6); } }
    return;
  }
  if (!Gs || e.pointerId !== Gs.id) return; const dx = e.clientX - Gs.x0, dy = e.clientY - Gs.y0;
  if (Gs.kind === 'table') { if (Math.hypot(dx, dy) > 8) Gs.moved = true; if (Gs.moved && G.zoom.s > 1.01) { G.zoom.x = Gs.zx + dx; G.zoom.y = Gs.zy + dy; clampZoom(); zoomApply(false); } return; }
  if (Gs.kind === 'exp') { if (dy > 80 && dy > Math.abs(dx)) { Gs = null; setP(0); buzz(6); } return; }
  if (!Gs.mode) { if (Math.hypot(dx, dy) < 9) return; Gs.mode = Gs.p0 < .5 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'reorder' : 'drag';
    const g = geo(), i = G.D.hand.indexOf(Gs.card), a = (Gs.p0 > .5 ? g.E : g.C)[i], q = relP({ clientX: Gs.x0, clientY: Gs.y0 }); if (!a) { Gs = null; return; } Gs.ox = q.x - a.x; Gs.oy = q.y - a.y; }
  const g = geo(), h = G.D.hand, from = h.indexOf(Gs.card), ex = Gs.p0 > .5, q = relP(e), x = q.x - Gs.ox, y = q.y - Gs.oy, ready = dropZone(q, g);
  if (ready && !(G.dragX && G.dragX.ready)) buzz(15); G.dragX = { id: Gs.card, x, y, ready, free: Gs.mode === 'drag' };
  if (!ready && (Gs.mode === 'reorder' || ex)) { let best = from, bd = 1e9; (ex ? g.E : g.C).forEach((c, i) => { const d = ex ? Math.hypot(c.x - x, c.y - y) : Math.abs(c.x - x); if (d < bd) { bd = d; best = i; } }); if (best !== from && from >= 0) { const [c] = h.splice(from, 1); h.splice(best, 0, c); buzz(4); } }
  layout(false);
}
function up(e) {
  if (!G) return; PT.delete(e.pointerId);
  if (two) { if (!PT.size) two = null; Gs = null; return; }
  if (!Gs || e.pointerId !== Gs.id) return; const g0 = Gs; Gs = null; const dx = e.clientX - g0.x0, dy = e.clientY - g0.y0;
  if (g0.kind === 'table') { if (g0.moved) return;
    if (g0.seat && +g0.seat.dataset.p !== mySeat()) { unselect(); peek(+g0.seat.dataset.p); return; }
    if (G.sel != null) { const c = ctr($('#trick')); if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < 100) { playMine(G.sel); return; } unselect(); return; }
    const now = performance.now(); if (now - lastTap.t < 320) { lastTap.t = 0; const r = $('#table').getBoundingClientRect(); if (G.zoom.s > 1.01) zoomTo(1, 0, 0); else zoomTo(1.8, e.clientX - r.left, e.clientY - r.top); zoomApply(true); } else lastTap = { t: now }; return; }
  if (g0.kind === 'exp') { if (Math.hypot(dx, dy) < 10) { G.sel = null; setP(0); } return; }
  if (!g0.mode) { tapCard(g0.card); return; }
  const d = G.dragX; G.dragX = null; if (d && d.ready) { G.sel = d.id; playMine(d.id); return; } layout(true);
}
addEventListener('pointermove', move); addEventListener('pointerup', up);
addEventListener('pointercancel', e => { PT.delete(e.pointerId); if (!PT.size) two = null; if (G && Gs && e.pointerId === Gs.id) { Gs = null; G.dragX = null; layout(true); } });
addEventListener('resize', () => { if (G && G.tab === 'jeu') { clampZoom(); zoomApply(false); layout(false); } });
document.addEventListener('visibilitychange', () => { if (G && !document.hidden) { kick(); if (G.tab === 'jeu') { syncD(); $('#trick').innerHTML = ''; paint(); } } });

/* ================= regard sur un joueur ================= */
function peek(p) {
  const v = G.V, k = seatK(p), lc = G.D.last[p], t = team(p), me = team(mySeat());
  sheet(`<div class=row style="gap:12px"><div class=av style="width:64px;height:64px;margin:0">${avOf(p)}</div><div><h2>${esc(nameOf(p))}</h2><div class=m>${t === me ? 'ton partenaire' : 'adversaire'}${k.k === 'ai' ? ` · IA niveau ${k.skill}` : ''}</div></div></div>
   <div class=c style="margin-top:12px"><div class=res><span>Cartes en main</span><b>${G.D.counts[p]}</b></div><div class=res><span>Plis de son équipe</span><b>${v ? v.ntr[t] : 0}</b></div><div class=res><span>Dernière carte jouée</span><b>${lc != null ? `<span class=minic>${cardHTML(lc)}</span>` : 'aucune'}</b></div></div>
   <button class="b w" data-a="shx">Fermer</button>`);
}

/* ================= fin de manche, fin de partie ================= */
function endNews(v) { const r = v.res; if (!r) return; logSys(`Fin de manche ${v.round} : ${r.made ? 'contrat réussi' : 'contrat chuté'}.`); }
export function endSheet() {
  const v = G.V; if (!v || !v.res) return; const r = v.res, b = r.bid, me = team(mySeat()), us = r.tk === me, over = v.phase === 'over', win = v.scores[me] > v.scores[1 - me], M = G.M;
  const title = over ? (win ? 'Victoire !' : 'Défaite…') : us ? (r.made ? 'Contrat réussi !' : 'Contrat chuté') : (r.made ? 'Ils ont réussi leur contrat' : 'Ils ont chuté !');
  const wins = M.meta ? M.meta.wins : [0, 0];
  sheet(`<h2 class="${(over ? win : us === r.made) ? 'pos' : 'neg'} big">${title}</h2><div class=m>${bidH(b.value, b.suit)} par ${esc(nameOf(b.by))}${b.surcoinched ? ' · surcoinché' : b.coinched ? ' · coinché' : ''}</div>
   <div class=c style="margin-top:12px"><div class=res><span></span><span class=m2><span>Nous</span><span>Eux</span></span></div>
    <div class=res><span>Points faits${v.opts.annonces ? ' (avec annonces)' : ''}</span><span class=m2><b>${r.pts[me]}</b><b>${r.pts[1 - me]}</b></span></div>
    <div class=res><span>Marqué cette manche</span><span class=m2><b class=pos>+${r.rd[me]}</b><b>+${r.rd[1 - me]}</b></span></div>
    <div class=res><span>Total</span><span class=m2><b>${v.scores[me]}</b><b>${v.scores[1 - me]}</b></span></div></div>
   <div class=m style="margin-bottom:8px">${v.opts.count === 'contract' ? 'Comptage « contrat seul » : le contrat réussi est marqué par les preneurs, chuté il va à la défense.' : 'Contrat + points faits ; chuté : 160 + contrat pour la défense.'} Coinché ×2, surcoinché ×4.</div>
   ${over ? `<div class=m>Parties gagnées : Nous ${(wins[me] || 0) + (win ? 1 : 0)} · Eux ${(wins[1 - me] || 0) + (win ? 0 : 1)}</div><div class=acts>${isAdmin() ? '<button class="b p" data-a="revanche">Revanche</button>' : '<button class=b disabled>En attente de la revanche</button>'}</div>`
      : `<div class=acts><button class="b p" data-a="next">Manche suivante</button></div>`}`);
}

/* ================= onglets Scores, Joueurs, Discussion ================= */
export function tabR() {
  if (!G) return;
  if (G.tab === 'scores') setHTML($('#vscores'), scoresH());
  else if (G.tab === 'joueurs') setHTML($('#vjoueurs'), joueursH());
  else if (G.tab === 'params') { setHTML($('#vparams'), paramsH()); bindParams(); }
  else if (G.tab === 'disc') { G.unread = 0; discR(); }
}
/* ---------- Scores : tableau, graphiques, correction ---------- */
const C_US = ['#1f7a43', '#7cc893'], C_THEM = ['#d0702a', '#f2b27a'];
function histOf() { const v = G.V; return v && Array.isArray(v.hist) ? v.hist : []; }
function scoresH() {
  const v = G.V, M = G.M, me = team(mySeat()), sc = v ? v.scores : (M.pub && M.pub.scores) || [0, 0], tot = v ? v.opts.target : (M.meta ? M.meta.opts.target : 1000), pc = x => Math.min(100, Math.round(x / tot * 100)), wins = M.meta ? M.meta.wins : [0, 0];
  const nm2 = t => [0, 1, 2, 3].filter(p => team(p) === t).map(nameOf).map(esc).join(' & ');
  const hist = histOf(), adm = isAdmin();
  const row = h => h.manual ? `<tr class="man${h.x ? ' xx' : ''}"><td class=m>✎</td><td><b>${esc(h.label || 'Correction')}</b><div class=m>ligne ajoutée par l’organisateur</div></td><td class="n pos">${h.rd[me] || '–'}</td><td class=n>${h.rd[1 - me] || '–'}</td></tr>`
    : `<tr class="${h.x ? 'xx' : ''}"><td class=m>${h.round}</td><td><b>${bidH(h.value, h.suit)}</b> <span class=m>${esc(nameOf(h.by))}</span><div class=m>${h.x ? '<span class=neg>manche annulée</span>' : `<span class="${h.made ? 'pos' : 'neg'}">${h.made ? 'réussi' : 'chuté'}</span>${h.surcoinched ? ' · surcoinché ×4' : h.coinched ? ' · coinché ×2' : ''}${h.ed ? ' · corrigé' : ''}`}</div></td><td class="n pos">${h.rd[me] || '–'}</td><td class=n>${h.rd[1 - me] || '–'}</td></tr>`;
  return `<div class="pad sc-${esc(scoreOf())}"><div class="c sbox"><div class=row style="justify-content:space-between"><span class=m>Partie en ${tot}${M.meta && M.meta.match > 1 ? ` · partie n°${M.meta.match}` : ''}</span><span class=m>${v ? 'Manche ' + v.round : ''}</span></div>
     <div class=hero><div><b>Nous</b> <span class=m>${nm2(me)}</span><div class="big pos">${sc[me]}</div><div class=bar><i style="width:${pc(sc[me])}%"></i></div></div><div><b>Eux</b> <span class=m>${nm2(1 - me)}</span><div class=big>${sc[1 - me]}</div><div class="bar e"><i style="width:${pc(sc[1 - me])}%"></i></div></div></div>
     ${(wins[0] || wins[1]) ? `<div class=m style="margin-top:8px">Parties gagnées : Nous ${wins[me]} · Eux ${wins[1 - me]}</div>` : ''}</div>
     <div class=sctools><button class="b s p" data-a="charts">${icon(IC.chart, 18)} Graphiques</button>${adm && v ? `<button class="b s" data-a="histed" aria-label="Corriger les scores">${icon(IC.pen, 18)} Corriger</button>` : ''}</div>
     <div class="c sbox">${hist.length ? `<table class=sct><thead><tr><th>#</th><th>Contrat</th><th class=n>Nous</th><th class=n>Eux</th></tr></thead><tbody>${hist.map(row).join('')}</tbody><tfoot><tr><td></td><td>Total</td><td class="n pos">${sc[me]}</td><td class=n>${sc[1 - me]}</td></tr></tfoot></table>` : '<div class=m>Aucune manche terminée pour l’instant.</div>'}</div>
     ${v && v.res && (v.phase === 'end' || v.phase === 'over') ? '<button class="b w" data-a="endsheet">Détail de la dernière manche</button>' : ''}</div>`;
}
/* les 4 graphiques : évolution des scores, répartition des points, plis par équipe, plis par joueur */
function chartDefs(big) {
  const hist = histOf().filter(h => !h.x), me = team(mySeat()), rounds = hist.filter(h => !h.manual), us = me, them = 1 - me;
  const lab = ['0', ...hist.map((h, i) => h.manual ? '✎' : String(h.round))];
  const cum = t => { let a = 0; return [0, ...hist.map(h => (a += h.rd[t] | 0))]; };
  const pts = { usOk: 0, usDown: 0, themOk: 0, themDown: 0 };
  for (const h of rounds) { const tk = team(h.by), ok = h.made; if (tk === us) { if (ok) pts.usOk += h.rd[us] | 0; else pts.themDown += h.rd[them] | 0; } else { if (ok) pts.themOk += h.rd[them] | 0; else pts.usDown += h.rd[us] | 0; } }
  const rl = rounds.map(h => String(h.round)), tw = rounds.map(h => Array.isArray(h.tw) ? h.tw : null);
  const teamTr = t => tw.map(x => x ? x.filter((n, p) => team(p) === t).reduce((a, b) => a + b, 0) : null);
  const cumTr = t => { let a = 0; return [0, ...teamTr(t).map(n => (a += n | 0))]; };
  const pcol = p => team(p) === us ? (p === mySeat() || (mySeat() < 0 && p === 0) ? C_US[0] : C_US[1]) : ([0, 1, 2, 3].filter(q => team(q) === them)[0] === p ? C_THEM[0] : C_THEM[1]);
  return [
    { k: 'sc', t: 'Évolution des scores', h: () => lineChart({ big, labels: lab, series: [{ name: 'Nous', color: C_US[0], values: cum(us) }, { name: 'Eux', color: C_THEM[0], values: cum(them) }], yLabel: 'points' }) },
    { k: 'pie', t: 'D’où viennent les points', h: () => pieChart([{ label: 'Nous : contrats réussis', value: pts.usOk, color: C_US[0] }, { label: 'Nous : adversaires chutés', value: pts.usDown, color: C_US[1] }, { label: 'Eux : contrats réussis', value: pts.themOk, color: C_THEM[0] }, { label: 'Eux : adversaires chutés', value: pts.themDown, color: C_THEM[1] }], big) },
    { k: 'trc', t: 'Plis cumulés par équipe', h: () => rl.length ? lineChart({ big, labels: ['0', ...rl], series: [{ name: 'Nous', color: C_US[0], values: cumTr(us) }, { name: 'Eux', color: C_THEM[0], values: cumTr(them) }], yLabel: 'plis' }) : '<div class="m cempty">Aucune manche terminée.</div>' },
  ];
}
function chartsOpen(one) {
  let o = $('#charts'); if (!o) { o = document.createElement('div'); o.id = 'charts'; o.className = 'fullov'; document.body.appendChild(o); }
  const D = chartDefs(!!one), adm = isAdmin() && G.V;
  o.innerHTML = `<div class=foh><button class=ic data-a="${one ? 'chartsall' : 'chartsclose'}" aria-label="${one ? 'Revenir aux graphiques' : 'Fermer'}">${icon(one ? IC.back : IC.close, 24)}</button><b>${one ? esc(D.find(d => d.k === one).t) : 'Graphiques de la partie'}</b>${adm ? `<button class="b s" data-a="histed" aria-label="Corriger les scores">${icon(IC.pen, 18)}</button>` : '<span></span>'}</div>
    ${one ? `<div class="cbig">${D.find(d => d.k === one).h()}</div>` : `<div class="quad q3">${D.map(d => `<button class=qcell data-a="chart1" data-k="${d.k}"><span class=qt>${esc(d.t)}${icon(IC.expand, 14)}</span>${d.h()}</button>`).join('')}</div>`}`;
  o.hidden = false; rotAllow(!!one);
}
addEventListener('hashchange', () => { if ($('#charts') && !/^#\/g\//.test(location.hash)) chartsClose(); });
function chartsClose() { const o = $('#charts'); if (o) o.remove(); rotAllow(false); }
/* seul un graphique en plein écran peut pivoter ; le reste de l'appli reste en portrait */
function rotAllow(on) {
  document.documentElement.classList.toggle('rotok', on);
  if (window.SPCApp && SPCApp.allowRotate) { try { SPCApp.allowRotate(on); } catch (e) {} return; }
  try { const so = screen.orientation; if (so && so.lock && matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches) (on ? so.lock('any') : so.lock('portrait')).catch(() => {}); } catch (e) {}
}
/* correction des scores par l'organisateur : une ligne par manche, annuler / corriger / supprimer / ajouter */
function histEditor() {
  if (!isAdmin()) return; const hist = histOf(), me = team(mySeat());
  sheet(`<h2>Historique et corrections</h2><div class=m>Une ligne par manche. Les totaux sont recalculés pour toute la table.</div>
   <div class=hed>${hist.map((h, i) => `<div class="hrow${h.x ? ' xx' : ''}" data-i="${i}"><div class=hl><b>${h.manual ? esc(h.label || 'Correction') : `Manche ${h.round}`}</b><small class=m>${h.manual ? 'ligne ajoutée' : `${esc(bidT(h.value, h.suit))} · ${esc(nameOf(h.by))} · ${h.made ? 'réussi' : 'chuté'}`}${h.x ? ' · annulée' : ''}</small></div>
     <label class=sr for=hn${i}>Nous</label><input type=number id=hn${i} inputmode=numeric value="${h.rd[me] | 0}"><label class=sr for=he${i}>Eux</label><input type=number id=he${i} inputmode=numeric value="${h.rd[1 - me] | 0}">
     <div class=ha><button class="b s" data-h="save" data-i="${i}">OK</button><button class="b s" data-h="cancel" data-i="${i}" data-v="${h.x ? 0 : 1}">${h.x ? 'Rétablir' : 'Annuler'}</button><button class="ic" data-h="del" data-i="${i}" aria-label="Supprimer la ligne">${icon(IC.trash, 18)}</button></div></div>`).join('') || '<div class=m>Aucune manche terminée.</div>'}</div>
   <div class="c" style="margin-top:10px"><b>Ajouter une ligne</b><div class=hrow><div class=hl><label class=sr for=hal>Libellé</label><input type=text id=hal maxlength="40" placeholder="Correction"></div><label class=sr for=han>Nous</label><input type=number id=han inputmode=numeric placeholder="Nous"><label class=sr for=hae>Eux</label><input type=number id=hae inputmode=numeric placeholder="Eux"><div class=ha><button class="b s p" data-h="add">Ajouter</button></div></div></div>
   <button class="b w" data-a="shx" style="margin-top:10px">Fermer</button>`);
  $('#sh').onclick = e => {
    const b = e.target.closest('[data-h]'); if (!b) return; const i = +b.dataset.i, k = b.dataset.h; let op;
    const rd = (n, x) => { const r = [0, 0]; r[me] = +$('#' + n).value || 0; r[1 - me] = +$('#' + x).value || 0; return r; };
    if (k === 'save') op = { k: 'edit', i, rd: rd('hn' + i, 'he' + i) };
    else if (k === 'cancel') op = { k: 'cancel', i, on: b.dataset.v === '1' };
    else if (k === 'del') op = { k: 'del', i };
    else if (k === 'add') op = { k: 'add', rd: rd('han', 'hae'), label: $('#hal').value.trim() || 'Correction' };
    if (!op) return;
    if (act({ t: 'fix', op }) !== false) toast(k === 'cancel' ? (op.on ? 'Manche annulée' : 'Manche rétablie') : k === 'del' ? 'Ligne supprimée' : k === 'add' ? 'Ligne ajoutée' : 'Ligne corrigée');
    setTimeout(() => { if ($('#sh .hed')) histEditor(); }, 900);
  };
}
/* ---------- Joueurs : invitation (QR) et participants ---------- */
function joueursH() {
  const v = G.V, M = G.M, adm = isAdmin(), link = M.meta ? `${base()}/#/j/${M.meta.code}` : '', o = M.meta ? M.meta.opts : {};
  const segb = (p, k, list, cur) => `<div class=seg>${list.map(([x, l]) => `<button class="${cur === x ? 'on' : ''}" data-a="aiset" data-p="${p}" data-k="${k}" data-v="${x}" ${adm ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
  const seatRow = p => { const k = seatK(p), isMe = k.k === 'h' && k.mid === M.me, mem = k.k === 'h' ? M.members.find(x => x.id === k.mid) : null, rel = (p - mySeat() + 4) & 3;
    return `<div class=who>${isMe ? '<button class=meed data-a="meedit" aria-label="Modifier mon pseudo et mon avatar">' : ''}<div class=av>${avOf(p)}</div><div class=nm><b>${esc(nameOf(p))}${k.k === 'ai' ? ' <span class=m>(IA)</span>' : ''}${isMe ? ' <span class=m>(toi)</span>' : ''}</b><span class=m>${seated() ? (rel === 0 ? 'toi' : rel === 2 ? 'partenaire' : 'adversaire') : (team(p) ? 'équipe Est-Ouest' : 'équipe Nord-Sud')}${mem ? (mem.online ? ' · <span class=pos>en ligne</span>' : ' · absent') : ''}${mem && mem.media > 0 ? ' · audio' : ''}${k.k === 'h' && k.mid === M.hostMember ? ' · mène la partie' : ''}</span></div>${isMe ? `<span class=meic>${icon(IC.pen || IC.edit, 16)}</span></button>` : ''}
     ${k.k === 'ai' && !seated() ? `<button class="b s p" data-a="take" data-p="${p}">Prendre</button>` : ''}${k.k === 'h' && adm && !isMe ? `<button class="b s" data-a="free" data-p="${p}">Libérer</button>` : ''}${k.k === 'h' && !isMe && !isGuest() && (seated() || adm) && mem && (!mem.online || mem.quit) && M.status === 'play' ? `<button class="b s" data-a="replace" data-p="${p}">Faire jouer une IA</button>` : ''}</div>
     ${k.k === 'ai' ? `<div class=aicfg><span class=m>Niveau${adm ? '' : ' (réglé par l’organisateur)'}</span>${segb(p, 'skill', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], k.skill)}<span class=m>Prise de risque</span>${segb(p, 'risk', [[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']], k.risk)}</div>` : ''}`; };
  const spect = M.members.filter(m => !m.quit && seatOfMember(m.id) < 0);
  return `<div class=pad>${M.status === 'lobby' && adm ? '<button class="b p w" data-a="start" style="margin:0 0 12px">Lancer la partie</button>' : ''}
   <div class="c inv"><button class=qrbig data-a="qr" aria-label="Afficher le QR code en plein écran">${link ? qrSvg(link, 210, '#14301f', 'QR code d’invitation') : ''}</button><h2>Inviter</h2><div class=m>Fais scanner le QR code : ton ami prend la place d’une IA${M.status === 'play' ? ' (avec l’accord de l’organisateur)' : ''}.</div>
    <div class=row style="justify-content:center;margin-top:8px"><button class="b s" data-a="cpy" data-k="inv">Copier le lien</button><button class="b s" data-a="shr" data-k="inv">Partager</button><button class="b s" data-a="qr" data-k="inv">Plein écran</button></div>
    <div class=m style="margin-top:6px">Code <b class=code>${M.meta ? esc(M.meta.code) : ''}</b> · autres liens dans Réglages › Codes de connexion</div></div>
   <div class=c><h2>À table</h2><div class=m style="margin-bottom:4px">Sens du jeu : ${o.dir === 'cw' ? 'celui des aiguilles d’une montre' : 'l’inverse des aiguilles d’une montre'}.</div>${[0, 1, 2, 3].map(seatRow).join('')}
    ${spect.length ? `<span class=lab>Spectateurs</span>${spect.map(m => `<div class=who><div class=av>${avHTML(m.av)}</div><div class=nm><b>${esc(m.name)}</b><span class=m>${m.online ? '<span class=pos>en ligne</span>' : 'absent'}</span></div></div>`).join('')}` : ''}</div></div>`;
}
/* ---------- Réglages de la partie (roue crantée) ---------- */
function paramsH() {
  const v = G.V, M = G.M, adm = isAdmin(), gst = isGuest(), o = M.meta ? M.meta.opts : {}, e = entry(G.gid) || {}, nt = e.notif || P.notif || {};
  const sect = (n, t, body, lock) => `<div class="c psec"><h2><span class=pn>${n}</span>${t}${lock ? ' <span class=tag>organisateur</span>' : ''}</h2>${body}</div>`;
  const tgb = (act, on, label, sub) => `<button class="tg ${on ? 'on' : ''}" data-a="${act}"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><i></i></button>`;
  const hist = histOf(), ttl = o.ttl | 0;
  return `<div class=pad>
   ${sect(1, 'Nom de la partie', adm ? `<div class=row style="flex-wrap:nowrap"><label class=sr for=gname>Nom</label><input type=text id=gname maxlength="60" value="${esc(M.meta ? M.meta.title : '')}" style="flex:1;min-width:0"><button class="b s p" data-a="grename2">Renommer</button></div><div class=m id=gnh></div>` : `<div><b>${esc(M.meta ? M.meta.title : '')}</b></div><div class=m>Seul l’organisateur peut la renommer.</div>`)}
   ${sect(2, 'Règles', `<div class=m>${rulesTxt(o)}</div>${adm ? `<div class=row style="margin-top:8px"><button class="b s" data-a="rules">Modifier les règles…</button><button class="b s" data-a="reset">Recommencer à zéro…</button>${v && v.phase === 'over' ? '<button class="b s p" data-a="revanche">Revanche</button>' : ''}</div>` : ''}`)}
   ${sect(3, 'Discussion', `${tgb('gchat', chatOn(), 'Bandeau de discussion sur le plateau', 'pour cette partie')}${tgb('tgbub2', bubOn(), 'Bulles près des joueurs')}<span class=lab>Messages tout prêts <small class=m>(communs à toutes tes parties)</small></span><div id=gqed></div>`)}
   ${gst ? '' : sect(4, 'Apparence', appearanceH(adm), adm)}
   ${sect(gst ? 4 : 5, 'Notifications', `${tgb('gnturn', nt.turn, 'Me prévenir quand c’est à moi de jouer', 'si l’écran du jeu n’est pas affiché')}${tgb('gnmsg', nt.msg, 'Me prévenir des nouveaux messages')}<div class=m>Vibrations et sons : dans ton profil.</div>`)}
   ${sect(gst ? 5 : 6, 'Codes de connexion', `<div class=lrow><span>Code d’invitation <b class=code>${M.meta ? esc(M.meta.code) : ''}</b></span><button class="b s" data-a="cpy" data-k="code">Copier</button></div>
     <div class=lrow><span><b>Lien d’invitation</b><small>pour un nouveau joueur</small></span><div class=row><button class="b s" data-a="cpy" data-k="inv">Copier</button><button class="b s" data-a="shr" data-k="inv">Partager</button><button class="b s" data-a="qr" data-k="inv">QR code</button></div></div>
     <div class=lrow><span><b>Mon lien de connexion</b><small>pour ouvrir la partie à ta place sur un autre appareil : ne le donne pas</small></span><div class=row><button class="b s" data-a="cpy" data-k="con">Copier</button><button class="b s" data-a="shr" data-k="con">Partager</button><button class="b s" data-a="qr" data-k="con">QR code</button></div></div>`)}
   ${gst ? sect(6, 'Quitter la partie', `<div class=m style="margin-bottom:8px">Ta place sera libérée ; l’organisateur pourra la donner à une IA.</div><div class=row><button class="b s d" data-a="leave">Quitter la partie…</button></div>`) : sect(7, 'Archivage et durée de vie', `<div class=row><button class="b s" data-a="arch">Archiver</button><button class="b s" data-a="leave">Quitter la partie…</button>${adm ? '<button class="b s d" data-a="delgame">Supprimer la partie…</button>' : ''}</div>
     <span class=lab>Durée de vie${adm ? '' : ' (réglée par l’organisateur)'}</span><div class=seg>${[[0, 'Celle du site'], [30, '30 j'], [90, '3 mois'], [365, '1 an']].map(([d, l]) => `<button class="${ttl === d ? 'on' : ''}" data-a="gttl" data-v="${d}" ${adm ? '' : 'disabled'}>${l}</button>`).join('')}</div>
     <div class=m style="margin-top:6px">Sans activité pendant cette durée, la partie est supprimée automatiquement.</div>
     ${!OFF.on && adm && window.SPCApp && SPCApp.toLocal ? `<div class=row style="margin-top:10px"><button class="b s p" data-a="tolocal">Passer la partie sans Internet</button></div>` : ''}
     ${OFF.app && adm ? `<div class=row style="margin-top:10px"><button class="b s p" data-a="tosync">Passer la partie en ligne</button><button class="b s" data-a="syncinfo">Liens en ligne</button><button class="b s" data-a="loclinks">Liens des joueurs (Wi-Fi)</button></div>` : ''}
     <div class=m style="margin-top:8px">${G.lats.length ? `Réactivité de tes derniers coups : ${(G.lats.reduce((x, y) => x + y, 0) / G.lats.length / 1000).toFixed(1).replace('.', ',')} s. ` : ''}${G.H ? 'Ton téléphone mène la partie (moteur et IA) ; si tu t’absentes, un autre joueur prend le relais.' : 'La partie est menée par le téléphone d’un des joueurs, et reprise automatiquement par un autre s’il s’absente.'}</div>`)}</div>`;
}
function appearanceH(adm) {
  const gb = gameBack(), imgs = P.backImgs || [];
  return `<span class=lab style="margin-top:0">Dos des cartes${adm ? ' (vu par tous les joueurs)' : ''}</span>
   ${adm ? `<div class=backs>${BACKS.map((bk, i) => `<button class="${!gb.custom && (gb.i | 0) === i ? 'on' : ''}" style="background:${esc(bk)}" data-a="gback" data-v="i:${i}" aria-label="Dos ${i + 1}"></button>`).join('')}${imgs.map((u, i) => `<button class="${gb.custom === u ? 'on' : ''}" style="background:${esc(backCSS({ custom: u }))}" data-a="gback" data-v="c:${i}" aria-label="Mon image ${i + 1}"></button>`).join('')}</div>` : `<div class=row><span class=minib style="background:${esc(backCSS(gb))}"></span></div>`}
   ${adm ? '' : `<div style="margin-top:10px"><button class="tg ${ownLook() ? 'on' : ''}" data-a="gown" data-v="${ownLook() ? 0 : 1}"><span>Mon propre tapis et tableau des scores sur ce téléphone</span><i></i></button></div>`}
   ${adm || ownLook() ? `<span class=lab>Tapis${adm ? ' (vu par tous les joueurs)' : ' (pour toi)'}</span><div class=felts>${FELTS.map(([k, l]) => `<button class="felt-${k}${feltOf() === k ? ' on' : ''}" data-a="gfelt" data-v="${k}"><span>${l}</span></button>`).join('')}</div>
   <span class=lab>Tableau des scores${adm ? ' (vu par tous les joueurs)' : ' (pour toi)'}</span>${scoreTiles(scoreOf(), 'gscore')}` : `<div class=m style="margin-top:6px">Tapis et tableau des scores : ceux choisis par l’organisateur.</div>`}`;
}
function bindParams() {
  const n = $('#gname'); if (n && !n.dataset.b) { n.dataset.b = 1; n.oninput = () => { const t = n.value.trim(); $('#gnh').textContent = ''; }; n.onkeydown = e => { if (e.key === 'Enter') gameClick('grename2', n); }; }
  const q = $('#gqed'); if (q && !q.firstChild) mountQuick(q);
}
function mountQuick(box) {
  const draw = list => { box.innerHTML = `${list.map((m, i) => `<div class=row style="flex-wrap:nowrap;margin-top:6px"><label class=sr for=gq${i}>Message ${i + 1}</label><input type=text id=gq${i} maxlength="40" value="${esc(m)}" style="flex:1;min-width:0"><button class="ic qmv" data-q="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Monter ce message">${icon(IC.up, 18)}</button><button class="ic qmv" data-q="dn" data-i="${i}" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Descendre ce message">${icon(IC.up, 18)}</button><button class=ic data-q="del" data-i="${i}" aria-label="Supprimer ce message">${icon(IC.trash, 18)}</button></div>`).join('')}<div class=row style="margin-top:8px">${list.length < 10 ? `<button class="b s" data-q="add">${icon(IC.plus, 16)} Ajouter</button>` : ''}<button class="b s" data-q="reset">Messages d’origine</button></div>`;
    box.querySelectorAll('input').forEach(x => { x.onchange = () => save(read()); }); };
  const read = () => [...box.querySelectorAll('input')].map(x => x.value.trim()).filter(Boolean);
  const save = l => { P.quick = l; saveP(); };
  box.onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; e.stopPropagation(); let l = read();
    if (b.dataset.q === 'del') l = [...box.querySelectorAll('input')].map(x => x.value.trim()).filter((v, i) => i !== +b.dataset.i && v);
    if (b.dataset.q === 'up' || b.dataset.q === 'dn') { l = [...box.querySelectorAll('input')].map(x => x.value.trim()); const i = +b.dataset.i, j = b.dataset.q === 'up' ? i - 1 : i + 1; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; l = l.filter(Boolean); }
    if (b.dataset.q === 'add') l.push('Nouveau message'); if (b.dataset.q === 'reset') l = QUICK0.slice();
    save(l); draw(l); if (b.dataset.q === 'add') { const ins = box.querySelectorAll('input'); ins[ins.length - 1].focus(); ins[ins.length - 1].select(); } };
  draw(quickMsgs());
}
export const rulesTxt = o => [`Partie en ${o.target}`, o.count === 'auto' ? 'contrat + points faits' : 'contrat seul', o.rules === 'enforce' ? 'coups imposés' : o.rules === 'free' ? 'coups libres' : 'coups avec alerte', o.annonces ? 'annonces' : 'sans annonces', o.ta ? 'tout atout / sans atout' : null, o.surcoinche ? 'surcoinche' : 'sans surcoinche', o.dir === 'cw' ? 'sens horaire' : 'sens anti-horaire'].filter(Boolean).join(' · ');
function sendMsg(t, k) { t = String(t || '').trim(); if (!t) return; const mi = $('#' + (k || 'msgin')); if (mi) { mi.value = ''; mi.defaultValue = ''; } api('POST', `/g/${G.gid}/chat`, { t }, G.e.token).then(() => kick()).catch(e => toast(errMsg(e))); }

/* ================= clics de l'écran de jeu ================= */
export async function gameClick(a, b) {
  if (!G) return false; const v = G.V, g = G;
  const post = (path, body, okMsg) => api('POST', `/g/${g.gid}${path}`, body || {}, g.e.token).then(r => { if (okMsg) toast(okMsg); kick(); return r; }).catch(e => { toast(errMsg(e)); throw e; });
  switch (a) {
    case 'tab': G.tab = b.dataset.k; showTab(); return true;
    case 'start': post('/start', {}, 'C’est parti !').then(() => { G.tab = 'jeu'; showTab(); }).catch(() => {}); return true;
    case 'shuf': act({ t: 'shuffle', m: b.dataset.v }); return true;
    case 'cut': act({ t: 'cut', k: G.cutK }); return true;
    case 'cutrand': act({ t: 'cut', k: 6 + RN(21) }); return true;
    case 'deal': act({ t: 'deal', pat: (v.legal.patterns || [[3, 2, 3]])[+b.dataset.v] }); return true;
    case 'bv': G.bv = +b.dataset.v; ctlR(); return true;
    case 'bs': G.bs = b.dataset.v; ctlR(); return true;
    case 'bpass': G.bs = null; act({ t: 'pass' }); return true;
    case 'bgo': if (G.bs) { const s = G.bs; G.bs = null; act({ t: 'bid', v: G.bv, s }); } return true;
    case 'co': act({ t: 'coinche' }); return true;
    case 'noco': act({ t: 'noCoinche' }); return true;
    case 'sur': act({ t: 'surcoinche' }); return true;
    case 'nosur': act({ t: 'noSurcoinche' }); return true;
    case 'decl': G.declDone = v.round; if (b.dataset.v === '1' && v.legal.declare) act({ t: 'declare', ids: v.legal.declare.map(x => x.id) }); else paint(); return true;
    case 'next': closeSheet(); act({ t: 'next' }); return true;
    case 'undo': act({ t: 'undo' }); return true;
    case 'endsheet': endSheet(); return true;
    case 'pile': showLastTrick(+b.dataset.t); return true;
    case 'zoom0': G.zoom = { s: 1, x: 0, y: 0 }; zoomApply(true); return true;
    case 'revanche': closeSheet(); post('/restart', { mode: 'revanche' }, 'Revanche !').then(() => { G.tab = 'jeu'; showTab(); }).catch(() => {}); return true;
    case 'reset': if (await ask('Recommencer à zéro ?', 'Les scores de la partie en cours seront effacés. Les mêmes joueurs restent à table.', 'Recommencer', true)) post('/restart', { mode: 'reset' }, 'Partie relancée').then(() => { G.tab = 'jeu'; showTab(); }).catch(() => {}); return true;
    case 'rules': rulesSheet(); return true;
    case 'aiset': { const p = +b.dataset.p; post('/seat', { seat: p, [b.dataset.k]: +b.dataset.v }).catch(() => {}); const s = G.M.seats[p]; if (s) s[b.dataset.k] = +b.dataset.v; tabR(); return true; }
    case 'free': replaceForm(+b.dataset.p, true); return true;
    case 'replace': { const p = +b.dataset.p; if (canDecide()) { replaceForm(p); return true; } if (!(await ask('Faire jouer une IA ?', `${esc(nameOf(p))} est absent. Une IA jouera à sa place ; il pourra reprendre une place en revenant.`, 'Remplacer par une IA'))) return true;
      post('/replace', { seat: p }).then(r => toast(r.pending ? 'Demande envoyée à l’organisateur' : 'Une IA prend sa place')).catch(() => {}); return true; }
    case 'take': post('/take', { seat: +b.dataset.p }).then(r => { if (r.pending) { G.myReq = { seat: +b.dataset.p, at: Date.now() }; toast('Demande envoyée à l’organisateur'); } else toast('Tu es à table'); paint(); }).catch(() => {}); return true;
    case 'reqok': case 'reqno': reqAnswer(b.dataset.id, a === 'reqok'); return true;
    case 'meedit': meEdit(); return true;
    case 'ctlmin': G.bidMin = G.bidMin === b.dataset.v ? null : b.dataset.v; ctlR(); return true;
    case 'mesav': { if (b.dataset.v) { G.meAv = b.dataset.v; $$('#sh .bank button').forEach(x => x.classList.toggle('on', x === b)); } return true; }
    case 'mesave': { const n = ($('#mename').value || '').trim().slice(0, 20); if (!n) { toast('Choisis un pseudo'); return true; } P.name = n; if (G.meAv) P.av = G.meAv; saveP(); closeSheet();
      api('POST', `/g/${G.gid}/me`, { name: myName(), av: myAv() }, G.e.token).then(() => kick()).catch(e => toast(errMsg(e))); dispatchEvent(new Event('spc-pushprofile')); toast('Profil mis à jour'); return true; }
    case 'pwait': popClose(); G.pWait = Date.now(); pauseR(); return true;
    case 'prepl': replaceForm(+b.dataset.p); return true;
    case 'prgo': { const p = +b.dataset.p, nm = ($('#prn').value || '').trim(); popClose(); G.selfRepl = p; const ai = { name: nm, skill: G.prSk || 3, risk: G.prRk || 3 };
      (b.dataset.f ? post('/seat', Object.assign({ seat: p, free: true }, ai)) : post('/replace', { seat: p, ai })).then(() => toast(`${nm || 'Une IA'} prend sa place`)).catch(() => {}); return true; }
    case 'prsk': G.prSk = +b.dataset.v; $$('#gpop [data-a=prsk]').forEach(x => x.classList.toggle('on', x === b)); return true;
    case 'prrk': G.prRk = +b.dataset.v; $$('#gpop [data-a=prrk]').forEach(x => x.classList.toggle('on', x === b)); return true;
    case 'pok': popClose(); return true;
    case 'chatopen': { const qk = $('#chatd .qk'); if (qk) qk.innerHTML = qkH(); } G.chatOpen = true; G.unread = 0; const ae = document.activeElement; if (ae && ae.blur) ae.blur(); chatR(); tabsR(); return true;
    case 'chatclose': G.chatOpen = false; chatR(); return true;
    case 'voice': voiceSheet(); return true;
    case 'vjoin': voiceJoin(b.dataset.v === 'cam'); return true;
    case 'vleave': voiceLeave(); return true;
    case 'vmic': if (G.voice) { G.voice.setMic(!G.voice.mic); voiceR(); } return true;
    case 'vcam': if (G.voice) G.voice.setCam(!G.voice.cam).then(voiceR); return true;
    case 'vresume': if (G.voice) G.voice.resume(); voiceR(); return true;
    case 'chaton': P.chatBar = b.dataset.v === '1'; saveP(); chatR(); discR(true); return true;
    case 'tolocal': toLocal(); return true;
    case 'loclinks': localLinks(G.gid, G.M.meta && G.M.meta.title); return true;
    case 'gown': addGame({ gid: G.gid, own: b.dataset.v === '1' }); applyLook(); tabR(); return true;
    case 'qr': qrSheet(b.dataset.k || 'inv'); return true;
    case 'cpy': { const t = b.dataset.k === 'code' ? G.M.meta.code : linkOf(b.dataset.k); copyText(t, b.dataset.k === 'code' ? 'Code copié' : 'Lien copié'); return true; }
    case 'shr': shareLink(b.dataset.k); return true;
    case 'qrprint': qrPrint(); return true;
    case 'qrsave': qrSave(); return true;
    case 'setgback': post('/back', { back: profBack() }, 'Dos des cartes changé pour tous').catch(() => {}); return true;
    case 'prefs': G.tab = 'params'; showTab(); return true;
    case 'setscore2': G.pickScore = b.dataset.v; $$('#sh .scst button').forEach(x => x.classList.toggle('on', x.dataset.v === G.pickScore)); return true;
    case 'okscore': if (G.pickScore) addGame({ gid: G.gid, score: G.pickScore }); closeSheet(); tabR(); return true;
    case 'gscore': case 'gfelt': { const k = a === 'gfelt' ? 'felt' : 'score';
      if (isAdmin()) { const lk = Object.assign({ felt: lookOf().felt, score: lookOf().score }, { [k]: b.dataset.v }); G.M.meta.look = lk; post('/look', { look: lk }, k === 'felt' ? 'Tapis changé pour tous' : 'Tableau des scores changé pour tous').catch(() => {}); }
      else addGame({ gid: G.gid, own: true, [k]: b.dataset.v });
      applyLook(); tabR(); return true; }
    case 'gback': { const [t, n] = b.dataset.v.split(':'); const bk = t === 'c' ? { custom: (P.backImgs || [])[+n] } : { i: +n }; if (G.M.meta) G.M.meta.back = bk; applyBack(); tabR(); post('/back', { back: bk }, 'Dos des cartes changé pour tous').catch(() => {}); return true; }
    case 'charts': chartsOpen(); return true;
    case 'chart1': chartsOpen(b.dataset.k); return true;
    case 'chartsall': chartsOpen(); return true;
    case 'chartsclose': chartsClose(); return true;
    case 'histed': chartsClose(); histEditor(); return true;
    case 'grename2': { const n = $('#gname'); const t = (n && n.value.trim()) || ''; if (!t) return true; const u = uniqTitle(t); post('/opts', { title: u }, u !== t ? `Nom déjà utilisé : « ${u} »` : 'Partie renommée').then(() => { addGame({ gid: g.gid, title: u }); if (G.M.meta) G.M.meta.title = u; header(); }).catch(() => {}); return true; }
    case 'gchat': addGame({ gid: g.gid, chat: !chatOn() }); chatR(); tabR(); return true;
    case 'tgbub2': P.bubbles = !bubOn(); saveP(); tabR(); return true;
    case 'gnturn': case 'gnmsg': { const e = entry(g.gid) || {}, nt = Object.assign({}, P.notif, e.notif || {}), k = a === 'gnturn' ? 'turn' : 'msg'; nt[k] = !nt[k]; addGame({ gid: g.gid, notif: nt }); if (nt[k] && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (x) {} } tabR(); return true; }
    case 'gttl': post('/ttl', { days: +b.dataset.v }, 'Durée de vie enregistrée').then(() => { if (G.M.meta) G.M.meta.opts.ttl = +b.dataset.v; tabR(); }).catch(() => {}); return true;
    case 'vgrid': vgridOpen(); return true;
    case 'vgclose': vgridClose(); return true;
    case 'vgzoom': G.vzoom = G.vzoom === b.dataset.m ? null : b.dataset.m; vgridR(); return true;
    case 'vgself': G.vself = !G.vself; vgridR(); return true;
    case 'spread': spreadSheet(+b.dataset.t); return true;
    case 'share': shareText(G.M.meta.title, 'Viens jouer à la coinche avec moi', linkOf('inv')); return true;
    case 'tosync': askSync(g.gid, G.M.meta && G.M.meta.title); return true;
    case 'syncinfo': syncStatus(g.gid).then(st => st ? showSync(st, G.M.meta && G.M.meta.title) : toast('Pas encore de transfert')); return true;
    case 'arch': post('/archive', { on: true }, 'Partie archivée').catch(() => {}); return true;
    case 'leave': if (await ask('Quitter la partie ?', 'Ta place sera reprise par une IA et la partie disparaîtra de ta liste.', 'Quitter', true)) { post('/leave').then(() => { dropGame(g.gid); location.hash = '#/'; }).catch(() => {}); } return true;
    case 'delgame': if (await ask('Supprimer la partie ?', 'Elle disparaîtra pour tous les joueurs.', 'Supprimer', true)) api('DELETE', `/g/${g.gid}`, undefined, g.e.token).then(() => { toast('Partie supprimée'); dropGame(g.gid); location.hash = '#/'; }).catch(e => toast(errMsg(e))); return true;
    case 'quick': sendMsg(b.dataset.v); return true;
    case 'send': sendMsg($('#' + (b.dataset.k || 'msgin')).value, b.dataset.k || 'msgin'); return true;
  }
  return false;
}
function rulesSheet() {
  const o = Object.assign({}, G.M.meta.opts), lobby = G.M.status === 'lobby';
  const rr = () => { $('#rulesb').innerHTML = rulesForm(o); };
  sheet(`<h2>Règles de la partie</h2><div class=m>${lobby ? 'Elles s’appliqueront au lancement.' : 'Elles s’appliqueront en recommençant la partie à zéro.'}</div><div id=rulesb></div><div class=acts style="margin-top:14px"><button class=b data-a="shx">Annuler</button><button class="b p" id=rulesok>${lobby ? 'Enregistrer' : 'Recommencer avec ces règles'}</button></div>`);
  rr(); $('#rulesb').onclick = e => { const x = e.target.closest('[data-o]'); if (!x) return; const k = x.dataset.o, val = x.dataset.v; o[k] = val === 'true' ? true : val === 'false' ? false : isNaN(+val) ? val : +val; rr(); };
  $('#rulesok').onclick = () => { closeSheet(); const p = lobby ? api('POST', `/g/${G.gid}/opts`, { opts: o }, G.e.token) : api('POST', `/g/${G.gid}/restart`, { mode: 'reset', opts: o }, G.e.token); p.then(() => { toast(lobby ? 'Règles enregistrées' : 'Partie relancée'); kick(); }).catch(e => toast(errMsg(e))); };
}
/* ---------- dos des cartes : celui de la partie, vu par tous ---------- */
function gameBack() { return (G && G.M.meta && G.M.meta.back) || profBack(); }
function applyBack() { document.documentElement.style.setProperty('--back', backCSS(G ? gameBack() : profBack())); }
/* ---------- QR code et liens (comme dans un groupe Cuenta mi !) ---------- */
const linkOf = k => k === 'con' ? `${base()}/#/c/${G.gid}/${G.M.me}/${G.e.token}` : `${base()}/#/j/${G.M.meta.code}`;
let QK = 'inv';
function qrSheet(k) {
  if (!G || !G.M.meta) return; QK = k; const link = linkOf(k), con = k === 'con';
  sheet(`<h2 style="text-align:center">${con ? 'Mon lien de connexion' : 'Inviter à la partie'}</h2><div class=m style="text-align:center">${con ? 'Scanne-le avec ton autre appareil pour y retrouver cette partie. Personnel : ne le donne à personne.' : `${esc(G.M.meta.title)} · scanne pour rejoindre`}</div>
   <div class=qrbox>${qrSvg(link, 300, '#14301f', 'QR code')}</div>${con ? '' : `<div class=codebig>${esc(G.M.meta.code)}</div>`}
   <div class=row style="flex-wrap:nowrap"><div class="m lnkt">${esc(link)}</div><button class="b s" data-a="cpy" data-k="${k}">Copier le lien</button></div>
   ${con ? '' : `<button class="b p w" data-a="qrprint">${icon(IC.printer, 18)} Imprimer l’affiche (A4)</button>`}<button class="b w" data-a="qrsave">Enregistrer le QR code (image)</button><button class="b w" data-a="shr" data-k="${k}">Partager…</button><button class="b w" data-a="shx">Fermer</button>`, { full: true });
}
function shareLink(k) {
  const link = linkOf(k), t = k === 'con' ? 'Ma partie Simply Play Cards' : `Viens jouer à la coinche avec moi : « ${G.M.meta.title} »`;
  shareText('Simply Play Cards', t, link);
}
function qrPrint() {
  let el = document.getElementById('poster'); if (el) el.remove(); el = document.createElement('div'); el.id = 'poster';
  el.innerHTML = `<div class=pk>Partie de coinche</div><div class=pt>${esc(G.M.meta.title)}</div><div class=pq>${qrSvg(linkOf('inv'), 420)}</div><div class=ps>Scanne pour rejoindre la partie</div><div class=pc>Code : <b>${esc(G.M.meta.code)}</b></div><div class=pf>Simply Play Cards · ${esc(base().replace(/^https?:\/\//, ''))}</div>`;
  document.body.appendChild(el); const done = () => { el.remove(); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); setTimeout(doPrint, 100); if (window.SPCApp) setTimeout(done, 90000);
}
function qrSave() {
  let c; try { c = qrCanvas(linkOf(QK), 1000); } catch (e) { toast('Enregistrement impossible'); return; }
  if (window.SPCApp && SPCApp.saveImage) { SPCApp.saveImage(c.toDataURL('image/png'), 'qr-' + (G.M.meta.title || 'partie').replace(/[^\w-]+/g, '-') + '.png'); return; }
  c.toBlob(b => { if (!b) { toast('Enregistrement impossible'); return; } const f = new File([b], 'qr-' + (G.M.meta.title || 'partie').replace(/[^\w-]+/g, '-') + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: G.M.meta.title }).catch(() => {}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); toast('QR code enregistré'); }, 'image/png');
}
/* ---------- styles du tableau des scores (avec aperçu) ---------- */
export function scoreTiles(cur, action) {
  return `<div class=scst>${[['moderne', 'Moderne'], ['carnet', 'Carnet'], ['ardoise', 'Ardoise']].map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" data-a="${action}" data-v="${k}"><span class="pv sc-${k}"><i class=sbox><em>Nous</em><em>Eux</em><u>120</u><u>80</u><u>250</u><u>–</u></i></span><span>${l}</span></button>`).join('')}</div>`;
}
function scoreSheet() { G.pickScore = null; sheet(`<h2>Style du tableau des scores</h2><div class=m style="margin-bottom:8px">Pour cette partie (ton choix par défaut se règle dans ton profil).</div>${scoreTiles(scoreOf(), 'setscore2')}<div class=acts style="margin-top:14px"><button class=b data-a="shx">Annuler</button><button class="b p" data-a="okscore">Valider</button></div>`); }
const FELTS = [['classique', 'Classique'], ['ardoise', 'Tableau d’écolier'], ['bistrot', 'Bistrot']];
function lookOf() { const l = G && G.M.meta && G.M.meta.look; return { felt: (l && l.felt) || P.felt || 'classique', score: (l && l.score) || P.score || 'moderne' }; }
function ownLook() { const e = G && entry(G.gid); return e && e.own && !isAdmin() ? e : null; }
function feltOf() { const o = ownLook(); return (o && o.felt) || lookOf().felt; }
function scoreOf() { const o = ownLook(); return (o && o.score) || lookOf().score; }
function applyLook() { const t = $('#table'); if (t) t.className = 'felt-' + feltOf(); if (G && G.tab === 'scores') tabR(); }
function endPanel(v) {
  const r = v.res, me = team(mySeat()); if (!r) return '';
  const b = r.bid, us = r.tk === me, over = v.phase === 'over', win = v.scores[me] > v.scores[1 - me];
  const title = over ? (win ? 'Victoire !' : 'Défaite…') : us ? (r.made ? 'Contrat réussi !' : 'Contrat chuté') : (r.made ? 'Ils ont réussi leur contrat' : 'Ils ont chuté !');
  return `<div class=hd><b class="${(over ? win : us === r.made) ? 'pos' : 'neg'}" style="font-size:1.15rem">${title}</b><span class=m>${bidH(b.value, b.suit)} · ${esc(nameOf(b.by))}${mult(b)}</span></div>
   <div class=rsum><div><span class=m>Nous</span><b class=pos>+${r.rd[me]}</b><small>${v.scores[me]}</small></div><div><span class=m>Eux</span><b>+${r.rd[1 - me]}</b><small>${v.scores[1 - me]}</small></div></div>
   <div class=acts><button class=b data-a="endsheet">Détail</button>${over ? (isAdmin() ? '<button class="b p" data-a="revanche">Revanche</button>' : '') : '<button class="b p" data-a="next">Manche suivante</button>'}</div>`;
}
/* plis de chaque équipe étalés sur le tapis, cartes visibles, légèrement décalées */
function paintSpreads() {
  const el = $('#spreads'); if (!el) return; const v = G.V;
  if (!v || !v.tr || !['end', 'over'].includes(v.phase) || G.animating) { if (el.innerHTML) el.innerHTML = ''; return; }
  const me = team(mySeat()), pts = v.res ? v.res.pts : [0, 0];
  const row = (t, i) => { const idx = v.tr.map((_, k) => k).filter(k => team(v.trw[k]) === t);
    return `<button class="spread s${i}" data-a="spread" data-t="${t}" aria-label="Voir tous les plis ${i ? 'adverses' : 'de notre équipe'}"><span class=sl>${i ? 'Eux' : 'Nous'} · ${idx.length} pli${idx.length > 1 ? 's' : ''} · ${pts[t]} pts</span><span class=sw>${idx.length ? idx.map((k, j) => `<span class=tk style="left:${j * 24}px">${v.tr[k].map((x, q) => `<span class=sc style="left:${q * 11}px">${cardHTML(x.c)}</span>`).join('')}</span>`).join('') : '<span class=m style="color:#fff">aucun pli</span>'}</span></button>`; };
  const h = row(1 - me, 1) + row(me, 0); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}
function spreadSheet(t) {
  const v = G.V; if (!v || !v.tr) return; const idx = v.tr.map((_, k) => k).filter(k => team(v.trw[k]) === t), me = team(mySeat());
  sheet(`<h2>${t === me ? 'Nos plis' : 'Leurs plis'} · ${idx.length}</h2><div class=m>${v.res ? `${v.res.pts[t]} points faits` : ''}</div><div class=tklist>${idx.map(k => `<div class=tkrow><span class=m>Pli ${k + 1}<br>${esc(nameOf(v.trw[k]))}</span><div class=tkc>${v.tr[k].map(x => `<div class=tkcard>${cardHTML(x.c)}<small>${esc(nameOf(x.p))}</small></div>`).join('')}</div></div>`).join('') || '<div class=m>Aucun pli.</div>'}</div><button class="b w" data-a="shx">Fermer</button>`);
}
export function rulesForm(o) {
  const seg = (k, list) => `<div class=seg>${list.map(([x, l]) => `<button type=button class="${o[k] === x ? 'on' : ''}" data-o="${k}" data-v="${x}">${l}</button>`).join('')}</div>`;
  const tg = (k, l) => `<button type=button class="tg ${o[k] ? 'on' : ''}" data-o="${k}" data-v="${!o[k]}"><span>${l}</span><i></i></button>`;
  return `<span class=lab>Partie en</span><div class=chips>${[500, 1000, 1500, 2000].map(x => `<button type=button class="chip ${o.target === x ? 'on' : ''}" data-o="target" data-v="${x}">${x.toLocaleString('fr-FR')}</button>`).join('')}</div>
   <span class=lab>Sens du jeu</span>${seg('dir', [['ccw', 'Inverse des aiguilles'], ['cw', 'Aiguilles d’une montre']])}
   <span class=lab>Comptage</span>${seg('count', [['contract', 'Contrat seul'], ['auto', 'Contrat + points faits']])}
   <span class=lab>Contrôle des coups</span>${seg('rules', [['enforce', 'Imposé'], ['warn', 'Avec alerte'], ['free', 'Libre']])}
   <div style="margin-top:10px">${tg('surcoinche', 'Surcoinche (×4)')}${tg('annonces', 'Annonces (tierce, cinquante, carrés…)')}${tg('ta', 'Tout atout / Sans atout')}</div>`;
}
/* accès pour les tests automatisés et le débogage dans la console */
window.__spc = { current: () => G, act, mySeat };

/* ================= 1.5 : discussion sur le plateau ================= */
const qkH = () => quickMsgs().map(q => `<button data-a="quick" data-v="${esc(q)}">${esc(q)}</button>`).join('');
const chatOn = () => { const e = G && entry(G.gid); return e && e.chat != null ? !!e.chat : P.chatBar !== false; };
const bubOn = () => P.bubbles !== false;
function msgsH(max) {
  const M = G.M, items = [...G.chat.map(c => ({ k: 'msg', mid: c.mid, t: c.t, at: c.at })), ...G.log].sort((a, b) => a.at - b.at).slice(-max);
  return items.length ? items.map(m => { if (m.k === 'sys') return `<div class=ev>${esc(m.t)}</div>`; const mem = M.members.find(x => x.id === m.mid);
    return m.mid === M.me ? `<div class="mg me"><div class=tx>${esc(m.t)}</div></div>` : `<div class=mg><div class=av>${avHTML(mem ? mem.av : 'b:0')}</div><div class=tx><small>${esc(mem ? mem.name : '?')}</small>${esc(m.t)}</div></div>`; }).join('') : '<div class=ev>Aucun message</div>';
}
function chatR() {
  if (!G || !$('#chatbar')) return; const bar = $('#chatbar'), dr = $('#chatd'), M = G.M;
  const show = chatOn() && G.tab === 'jeu'; bar.hidden = !show || G.chatOpen; dr.hidden = !show || !G.chatOpen;
  if (G.tab === 'disc') discMsgs();
  if (!show) return;
  if (G.chatOpen) { const box = dr.querySelector('.cmsgs'), atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 30; setHTML(box, msgsH(60)); if (atEnd || !box.dataset.s) { box.scrollTop = box.scrollHeight; box.dataset.s = 1; } G.unread = 0; return; }
  const last = [...G.chat].reverse().find(c => c.mid !== M.me), fresh = last && Date.now() - last.at < 20000;
  const mem = last && M.members.find(x => x.id === last.mid);
  bar.querySelector('.cbl').textContent = fresh ? `${mem ? mem.name : '?'} : ${last.t}` : 'Écrire à la table…';
  bar.classList.toggle('fresh', !!fresh); const bd = bar.querySelector('.bdg'); bd.hidden = !G.unread; bd.textContent = G.unread || '';
  if (fresh) { clearTimeout(chatR.t); chatR.t = setTimeout(chatR, 20500 - (Date.now() - last.at)); }
  voiceBtn();
}
function discMsgs() { const box = $('#vdisc .dmsgs'), sc = $('#vdisc'); if (!box) return; const atEnd = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 40; setHTML(box, msgsH(150)); if (atEnd || !box.dataset.s) { sc.scrollTop = sc.scrollHeight; box.dataset.s = 1; } }
function discR(force) {
  const vd = $('#vdisc'); if (!vd) return;
  if (force || !vd.querySelector('.dmsgs')) {
    const keep = $('#msgin') ? $('#msgin').value : '';
    vd.innerHTML = `<div class=dset><div class="c dcard" id=vcard></div></div>
     <div class="msgs dmsgs"></div>
     <div class=cmp><div class=qk>${qkH()}</div>
     <div class=row><label for=msgin class=sr>Message</label><input type=text id=msgin maxlength="300" placeholder="Écrire à la table…" enterkeyhint="send"><button class=send data-a="send" data-k="msgin" aria-label="Envoyer">${icon(IC.send, 20)}</button></div></div>`;
    const mi = $('#msgin'); mi.value = keep; mi.onkeydown = e => { if (e.key === 'Enter') sendMsg(mi.value, 'msgin'); };
  }
  discMsgs(); voiceR();
}

/* ================= 1.5 : demandes à l'organisateur, joueurs absents ================= */
function popOpen(h, key) { const p = $('#gpop'); if (!p) return; p.innerHTML = `<div class=gpc role=dialog aria-modal=true>${h}</div>`; p.dataset.k = key || ''; p.hidden = false; buzz([30, 40, 30]); }
function popClose(key) { const p = $('#gpop'); if (!p || (key && p.dataset.k !== key)) return; p.hidden = true; p.innerHTML = ''; p.dataset.k = ''; }
const popOn = () => { const p = $('#gpop'); return p && !p.hidden; };
function memName(mid) { const m = G.M.members.find(x => x.id === mid); return m ? m.name : '?'; }
function reqsR() {
  if (!G || !G.M.meta) return; const M = G.M, reqs = M.meta.reqs || [];
  const mine = reqs.find(r => r.mid === M.me && r.k !== 'replace');
  if (G.myReq && !mine) { if (!seated()) toast('L’organisateur n’a pas accepté ta demande (ou elle a expiré).', 4000); else toast('L’organisateur t’a fait une place : à toi de jouer !'); G.myReq = null; }
  else if (mine) G.myReq = { seat: mine.seat, at: mine.at };
  const cur = $('#gpop') && $('#gpop').dataset.k; if (cur && cur.startsWith('req:') && !reqs.some(r => 'req:' + r.id === cur)) popClose(cur);
  if (!isAdmin() || popOn()) return;
  const r = reqs.find(x => !G.reqAsked.has(x.id)); if (!r) return;
  const sk = seatK(r.seat), what = r.k === 'replace' ? `<b>${esc(memName(r.mid))}</b> propose de faire jouer une IA à la place de <b>${esc(memName(r.target))}</b>, absent.`
    : `<b>${esc(memName(r.mid))}</b> veut prendre la place de <b>${esc(sk.k === 'ai' ? sk.name : nameOf(r.seat))}</b>${sk.k === 'ai' ? ' (IA)' : ''}.`;
  popOpen(`<div class=gpt>${r.k === 'replace' ? 'Remplacer un joueur ?' : 'Nouveau joueur'}</div><p>${what}</p><div class=acts><button class=b data-a="reqno" data-id="${esc(r.id)}">Refuser</button><button class="b p" data-a="reqok" data-id="${esc(r.id)}">Accepter</button></div>`, 'req:' + r.id);
}
function reqAnswer(id, ok) { G.reqAsked.add(id); popClose(); api('POST', `/g/${G.gid}/req`, { id, ok }, G.e.token).then(r => { toast(r.res === 'done' ? 'C’est fait' : r.res === 'refused' ? 'Demande refusée' : 'Cette demande n’est plus valable'); kick(); }).catch(e => toast(errMsg(e))); setTimeout(reqsR, 400); }
/* ---------- 1.7 : un joueur assis est parti ou ne répond plus → partie en pause ---------- */
function meEdit() {
  G.meAv = P.av;
  sheet(`<h2>Mon pseudo et mon avatar</h2><div class=m>Ils changent dans toutes tes parties${window.SPCApp ? ' et dans les deux vues de l’appli' : ''}.</div>
    <label class=lab for=mename>Pseudo</label><input type=text id=mename maxlength="20" value="${esc(myName())}" style="width:100%">
    <span class=lab>Avatar</span><div class=bank>${BANK.map((x, i) => `<button class="${P.av === 'b:' + i ? 'on' : ''}" data-a="mesav" data-v="b:${i}" aria-label="Personnage ${i + 1}">${avatarSVG(x[0], x[1], false)}</button>`).join('')}${P.avPhotos.map((u, i) => `<button class="${P.av === 'p:' + i ? 'on' : ''}" data-a="mesav" data-v="p:${i}" aria-label="Ma photo ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>
    <div class=m style="margin-top:6px">Pour ajouter une photo : Profil › Compte.</div>
    <div class=acts><button class=b data-a="shx">Annuler</button><button class="b p" data-a="mesave">Enregistrer</button></div>`);
}
function pausedList() {
  if (!G || !G.M || G.M.status !== 'play' || !G.M.seats || (G.V && G.V.phase === 'over')) return [];
  const out = [];
  for (let p = 0; p < 4; p++) { const k = seatK(p); if (k.k !== 'h' || k.mid === G.M.me) continue; const mem = G.M.members.find(x => x.id === k.mid); if (!mem) continue;
    /* un téléphone qui se met en veille quelques secondes ne bloque pas la table : 20 s de grâce en plus des 30 s du serveur */
    const os = G.offSince || (G.offSince = {}); if (mem.online || mem.quit) delete os[mem.id]; else if (!os[mem.id]) os[mem.id] = Date.now();
    if (mem.quit || (os[mem.id] && Date.now() - os[mem.id] > 20000)) out.push({ p, mem, quit: !!mem.quit }); }
  /* sans Internet, la partie dépend du téléphone de l'organisateur : s'il ne répond plus, on l'attend */
  if (OFF.on && !isAdmin()) { const adm = G.M.members.find(m => m.role === 'admin' && !m.quit); if (adm && !out.some(x => x.mem.id === adm.id)) { const os = G.offSince || (G.offSince = {}); if (adm.online) delete os[adm.id]; else if (!os[adm.id]) os[adm.id] = Date.now(); if (os[adm.id] && Date.now() - os[adm.id] > 20000) out.push({ p: -1, mem: adm, quit: false }); } }
  return out;
}
const canDecide = () => isAdmin() || !isGuest() && !OFF.on && !G.M.members.some(m => m.role === 'admin' && !m.quit && m.online && m.id !== G.M.me);
function pauseR() {
  if (!G || !$('#vjeu')) return; const L = pausedList(); let box = $('#pausebox');
  clearTimeout(G.pT); if (G.offSince && Object.keys(G.offSince).length) { const g = G; G.pT = setTimeout(() => { if (G === g) pauseR(); }, 4000); }
  if (!L.length) { if (box) box.remove(); if (G.wasPaused) { G.wasPaused = false; popClose('pause'); toast('La partie reprend'); if (G.H) hostRun(); } return; }
  const dec = canDecide(), isOrg = x => x.mem.role === 'admin', why = x => isOrg(x) && OFF.on ? `L’organisateur (${esc(x.mem.name)}) ne répond plus` : `${esc(x.mem.name)} ${x.quit ? 'a quitté la partie' : 'ne répond plus'}`;
  if (!box) { box = document.createElement('div'); box.id = 'pausebox'; $('#vjeu').appendChild(box); }
  setHTML(box, `<div class=pbi>${icon(IC.pause || IC.users, 22)}</div><div class=pbt><b>Partie en pause</b><span>${L.map(why).join(' · ')}</span>${dec ? '' : L.some(isOrg) && OFF.on ? '<small>La partie est sur son téléphone : attends son retour.</small>' : '<small>L’organisateur choisit : l’attendre ou la remplacer par une IA.</small>'}</div>${dec ? `<button class="b s p" data-a="prepl" data-p="${L[0].p}">Remplacer…</button>` : ''}`);
  const key = L.map(x => x.mem.id + (x.quit ? 'q' : '')).join(',');
  if (G.pauseKey !== key) {
    G.pauseKey = key; G.wasPaused = true; const x = L[0];
    if (dec) popOpen(`<div class=gpt>${why(x)}</div><p>La partie est en pause pour tout le monde. ${x.quit ? 'Tu peux la faire remplacer par une IA, ou attendre qu’un autre joueur prenne sa place avec le QR code d’invitation.' : 'Veux-tu l’attendre ou la remplacer par une IA ?'}</p><div class=acts><button class=b data-a="pwait">Attendre</button><button class="b p" data-a="prepl" data-p="${x.p}">Remplacer par une IA…</button></div>`, 'pause');
    else popOpen(`<div class=gpt>Partie en pause</div><p>${why(x)}. ${isOrg(x) && OFF.on ? 'La partie est sur son téléphone : elle reprendra dès qu’il revient (appli ouverte, Wi-Fi actif).' : 'L’organisateur choisit de l’attendre ou de la remplacer par une IA.'}</p><div class=acts><button class="b p" data-a="pok">D’accord</button></div>`, 'pause');
  }
}
function replaceForm(p, free) {
  const used = new Set([0, 1, 2, 3].map(q => seatK(q)).filter(k => k.k === 'ai').map(k => k.name)), def = [...(P.aiNames || []), 'Agathe', 'Francis', 'Manon', 'Gaston', 'Lucette', 'Raymond', 'Simone', 'Marcel'].find(n => n && !used.has(n)) || 'Marcel';
  G.prSk = P.aiSkill || 3; G.prRk = P.aiRisk || 3;
  popOpen(`<div class=gpt>${free ? 'Libérer la place de ' : 'Remplacer '}${esc(nameOf(p))}${free ? '' : ' par une IA'}</div>${free ? `<p class=m style="margin:0 0 6px">Une IA jouera à sa place ; ${esc(nameOf(p))} pourra reprendre une place libre plus tard. Toute la table est prévenue.</p>` : ''}<label class=lab for=prn style="margin-top:0">Nom de l’IA</label><input type=text id=prn maxlength="20" value="${esc(def)}" style="width:100%">
    <span class=lab>Niveau</span><div class=seg>${[1, 2, 3, 4, 5].map(x => `<button class="${G.prSk === x ? 'on' : ''}" data-a="prsk" data-v="${x}">${x}</button>`).join('')}</div>
    <span class=lab>Prise de risque</span><div class=seg>${[[2, 'Prudente'], [3, 'Normale'], [4, 'Osée']].map(([x, l]) => `<button class="${G.prRk === x ? 'on' : ''}" data-a="prrk" data-v="${x}">${l}</button>`).join('')}</div>
    <div class=acts style="margin-top:14px"><button class=b data-a="${free ? 'pok' : 'pwait'}">${free ? 'Annuler' : 'Attendre encore'}</button><button class="b ${free ? 'd' : 'p'}" data-a="prgo" data-p="${p}" ${free ? 'data-f="1"' : ''}>${free ? 'Libérer la place' : 'Remplacer'}</button></div>`, 'pause');
}
/* un siège change de main : tout le monde est prévenu */
function seatsDiff(prev, next, members) {
  if (!prev || !next || !G || G.first) return;
  for (let p = 0; p < 4; p++) {
    const a = prev[p], b = next[p]; if (!a || !b) continue;
    const nm = mid => { const m = (members || []).find(x => x.id === mid) || G.M.members.find(x => x.id === mid); return m ? m.name : '?'; };
    if (a.k === 'h' && b.k === 'ai') {
      if (G.selfRepl === p) { G.selfRepl = null; continue; }
      const me = a.mid === G.M.me;
      popOpen(`<div class=gpt>${me ? 'Tu as été remplacé' : 'Changement à la table'}</div><p>${me ? `L’organisateur a fait jouer une IA (${esc(b.name)}) à ta place. Tu regardes la partie ; tu peux reprendre une place dans l’onglet Joueurs.` : `${esc(nm(a.mid))} est remplacé${''} par une IA : <b>${esc(b.name)}</b> (niveau ${b.skill || 3}).`}</p><div class=acts><button class="b p" data-a="pok">D’accord</button></div>`, 'seat' + p);
    } else if (b.k === 'h' && (a.k === 'ai' || a.mid !== b.mid) && b.mid !== G.M.me) toast(`${nm(b.mid)} prend la place de ${a.k === 'ai' ? a.name : nm(a.mid)}`, 4000);
  }
}

/* ================= 1.5 : audio et vidéo ================= */
function voiceOf() {
  if (!G.voice) G.voice = new Voice(G.M.me, (to, d) => api('POST', `/g/${G.gid}/rtc`, { to, d }, G.e.token).catch(() => {}), () => { voiceR(); paintVideos(); });
  return G.voice;
}
function voiceSync() {
  if (!G || !G.voice || !G.voice.on) { paintVideos(); return; }
  const act = G.M.members.filter(m => m.media > 0 && m.online && !m.quit && m.id !== G.M.me).map(m => m.id);
  G.voice.update(act); paintVideos(); voiceBtn();
}
async function voiceJoin(cam) {
  const v = voiceOf(); if (!v.supported) { toast('Ton navigateur ne gère pas l’audio en direct.'); return; }
  if (v.on) v.stop(); closeSheet(); toast(cam ? 'Activation du micro et de la caméra…' : 'Activation du micro…');
  await v.start(cam); if (v.err) toast(v.err, 5000);
  try { await api('POST', `/g/${G.gid}/media`, { m: v.cam ? 2 : 1 }, G.e.token); } catch (e) { toast(errMsg(e)); }
  addGame({ gid: G.gid, voice: cam ? 'v' : 'a' }); kick(); voiceR(); voiceSync();
}
async function voiceLeave() {
  if (G.voice) G.voice.stop(); addGame({ gid: G.gid, voice: '' }); closeSheet();
  try { await api('POST', `/g/${G.gid}/media`, { m: 0 }, G.e.token); } catch (e) {} kick(); voiceR(); paintVideos();
}
function voiceCardH() {
  const v = G.voice, on = v && v.on, M = G.M, act = M.members.filter(m => m.media > 0 && !m.quit && m.id !== M.me);
  const sec = window.isSecureContext && navigator.mediaDevices;
  const secUrl = !sec && OFF.on && OFF.tls ? `https://${location.hostname}:${OFF.tls}/#/c/${G.gid}/${M.me}/${G.e.token}` : '';
  if (!on) return `<h2>Audio et vidéo</h2><div class=m>Parlez-vous pendant la partie, comme autour d’une vraie table. Une fois activé, le son reste ouvert ; tu peux couper ton micro à tout moment.</div>
    ${secUrl ? `<div class="c secbox"><b>Pour utiliser ton micro et ta caméra</b><div class=m>Sur le Wi-Fi du téléphone, ton navigateur exige une connexion sécurisée. Ouvre la version sécurisée : il affichera un avertissement (« connexion non privée »). Touche <b>Paramètres avancés</b> puis <b>Continuer</b> (iPhone : <b>Afficher les détails</b> puis <b>visiter ce site</b>). Tu retrouves ta place automatiquement.</div><a class="b p w" href="${esc(secUrl)}" style="margin-top:8px">Ouvrir la version sécurisée</a></div>` : sec ? '' : '<div class=m>Ce navigateur ne peut pas utiliser ton micro ici : tu entendras et verras les autres seulement.</div>'}
    ${act.length ? `<div class=m style="margin-top:6px">Déjà en audio : ${act.map(m => esc(m.name)).join(', ')}</div>` : ''}
    <div class=row style="margin-top:10px"><button class="b s p" data-a="vjoin" data-v="aud">${icon(IC.phone, 18)} Activer l’audio</button><button class="b s" data-a="vjoin" data-v="cam">${icon(IC.cam, 18)} Audio + vidéo</button></div>
    <div class=m style="margin-top:6px;font-size:.8rem">Connexion directe entre téléphones : ça marche sur un même Wi-Fi et avec la plupart des box ; entre deux connexions 4G, ça peut échouer.</div>`;
  const peers = act.map(m => { const p = v.peers.get(m.id), st = p ? p.pc.connectionState : (m.online ? 'connexion…' : 'absent'); return `<span class=vpeer>${esc(m.name)} <small class="${st === 'connected' ? 'pos' : 'm'}">${st === 'connected' ? 'connecté' : st === 'failed' ? 'échec' : st === 'new' || st === 'connecting' ? 'connexion…' : esc(st)}</small></span>`; }).join('');
  return `<h2>Audio et vidéo <span class="tag on">actif</span></h2>${v.err ? `<div class="m neg">${esc(v.err)}</div>` : ''}${v.blocked ? '<button class="b p w" data-a="vresume">Activer le son</button>' : ''}
    <div class=vpeers>${peers || '<span class=m>Personne d’autre pour l’instant : les autres joueurs doivent aussi activer l’audio.</span>'}</div>
    <div class=row style="margin-top:10px">${v.local && v.local.getAudioTracks().length ? `<button class="b s${v.mic ? '' : ' p'}" data-a="vmic">${icon(v.mic ? IC.mic : IC.micoff, 18)} ${v.mic ? 'Couper le micro' : 'Rallumer le micro'}</button>` : ''}${v.canCapture ? `<button class="b s" data-a="vcam">${icon(v.cam ? IC.camoff : IC.cam, 18)} ${v.cam ? 'Couper la caméra' : 'Allumer la caméra'}</button>` : ''}<button class="b s d" data-a="vleave">${icon(IC.phoneoff, 18)} Quitter</button></div>
    <button class="b w p" data-a="vgrid" style="margin-top:10px">${icon(IC.grid, 18)} Afficher les vidéos en grand</button>`;
}
function voiceR() { if (!G) return; const c = $('#vcard'); if (c) setHTML(c, voiceCardH()); if ($('#sh .vsheet')) setHTML($('#sh .vsheet'), voiceCardH()); voiceBtn(); vgridR(); }
function voiceSheet() { if (G.voice && G.voice.blocked) G.voice.resume(); sheet(`<div class=vsheet>${voiceCardH()}</div><button class="b w" data-a="shx" style="margin-top:10px">Fermer</button>`); }
function voiceBtn() {
  const b = $('#chatbar .cbv'); if (!b || !G) return; const v = G.voice, on = v && v.on, others = G.M.members.some(m => m.media > 0 && m.id !== G.M.me && !m.quit);
  b.hidden = !(on || others); b.className = 'cbv' + (on ? (v.mic ? ' on' : ' mute') : ' inv') + (v && v.blocked ? ' blk' : '');
  b.innerHTML = icon(on ? (v.mic && v.local ? IC.mic : IC.micoff) : IC.phone, 18); b.setAttribute('aria-label', on ? 'Audio activé : réglages' : 'Des joueurs sont en audio : rejoindre');
}
function paintVideos() {
  if (!G || !$('#seats')) return; const v = G.voice;
  for (let p = 0; p < 4; p++) {
    const el = seatEl(p); if (!el) continue; const k = seatK(p), av = el.querySelector('.av'); if (!av) continue;
    const mid = k.k === 'h' ? k.mid : null, mem = mid && G.M.members.find(x => x.id === mid);
    const s = v && v.on && mid ? v.streamOf(mid) : null, vid = s && (mid === G.M.me ? v.cam : v.hasVideo(mid));
    let ve = av.querySelector('video');
    if (vid) { if (!ve) { ve = document.createElement('video'); ve.className = 'vid'; ve.muted = true; ve.autoplay = true; ve.setAttribute('playsinline', ''); av.appendChild(ve); } if (ve.srcObject !== s) { ve.srcObject = s; ve.play().catch(() => {}); } ve.classList.toggle('me', mid === G.M.me); }
    else if (ve) ve.remove();
    let mi = av.querySelector('.mici'); const on = !!(mem && mem.media > 0);
    if (on && !mi) { mi = document.createElement('i'); mi.className = 'mici'; mi.innerHTML = icon(IC.mic, 11); av.appendChild(mi); } else if (!on && mi) mi.remove();
  }
}
/* appli Android en ligne : emporter la partie sur le Wi-Fi local du téléphone */
async function toLocal() {
  if (!(await ask('Emporter la partie sans Internet ?', 'La partie s’arrête ici et continue sur ce téléphone, qui crée un Wi-Fi local. Les autres joueurs le rejoindront avec un QR code. Tu pourras la renvoyer en ligne plus tard.', 'Emporter la partie'))) return;
  try { SPCApp.toLocal(JSON.stringify({ gid: G.gid, mid: G.M.me, token: G.e.token, title: G.M.meta ? G.M.meta.title : '' })); toast('Transfert vers ce téléphone…'); } catch (e) { toast('Impossible : mets l’appli à jour.'); }
}

/* ---------- vidéos en grand : 4 cadrans, ma vidéo réductible, zoom sur une personne ---------- */
function vgridOpen() { G.vgrid = true; G.vtiles = G.vtiles || new Map(); vgridR(); }
function vgridClose() { if (!G) return; G.vgrid = false; const o = $('#vgrid'); if (o) o.remove(); if (G.vtiles) G.vtiles.clear(); }
function vgridR() {
  if (!G || !G.vgrid) return; const v = G.voice;
  let o = $('#vgrid'); if (!o) { o = document.createElement('div'); o.id = 'vgrid'; o.className = 'fullov vg'; o.innerHTML = `<div class=foh><button class=ic data-a="vgclose" aria-label="Fermer">${icon(IC.close, 24)}</button><b>Vidéos</b><span class=vgb></span></div><div class=vtiles></div><div class=vgself></div>`; document.body.appendChild(o); }
  const ids = [G.M.me, ...G.M.members.filter(m => m.media > 0 && !m.quit && m.id !== G.M.me).map(m => m.id)];
  const others = ids.slice(1), self = G.M.me;
  o.querySelector('.vgb').innerHTML = v && v.on ? `<button class=ic data-a="vmic" aria-label="${v.mic ? 'Couper le micro' : 'Rallumer le micro'}">${icon(v.mic ? IC.mic : IC.micoff, 22)}</button><button class=ic data-a="vcam" aria-label="Caméra">${icon(v.cam ? IC.cam : IC.camoff, 22)}</button><button class=ic data-a="vgself" aria-label="${G.vself ? 'Agrandir ma vidéo' : 'Réduire ma vidéo'}">${icon(G.vself ? IC.expand : IC.minimize, 22)}</button>` : '';
  const tile = mid => {
    let t = G.vtiles.get(mid); const mem = G.M.members.find(x => x.id === mid), seat = seatOfMember(mid);
    if (!t) { t = document.createElement('button'); t.className = 'vtile'; t.dataset.a = 'vgzoom'; t.dataset.m = mid; t.innerHTML = `<video autoplay playsinline muted></video><span class=vav></span><span class=vnm></span>`; G.vtiles.set(mid, t); }
    const s = v && v.on ? v.streamOf(mid) : null, has = !!(s && (mid === self ? v.cam : v.hasVideo(mid))), ve = t.querySelector('video');
    if (has && ve.srcObject !== s) { ve.srcObject = s; ve.play().catch(() => {}); } if (!has && ve.srcObject) ve.srcObject = null;
    t.classList.toggle('novid', !has); t.classList.toggle('me', mid === self); t.classList.toggle('zoom', G.vzoom === mid);
    t.querySelector('.vav').innerHTML = seat >= 0 ? avOf(seat) : avHTML(mem ? mem.av : 'b:0');
    t.querySelector('.vnm').textContent = (mid === self ? 'Toi' : (mem ? mem.name : '?')) + (mem && mem.media > 0 ? '' : ' · sans audio');
    return t;
  };
  const box = o.querySelector('.vtiles'), pip = o.querySelector('.vgself');
  const main = G.vzoom && ids.includes(G.vzoom) ? [G.vzoom] : (G.vself ? others : ids);
  const list = main.map(tile); box.className = 'vtiles n' + Math.min(4, Math.max(1, list.length)) + (G.vzoom ? ' z' : '');
  [...box.children].forEach(c => { if (!list.includes(c)) c.remove(); }); list.forEach(t => box.appendChild(t));
  const pipIds = G.vzoom ? ids.filter(x => x !== G.vzoom) : (G.vself ? [self] : []);
  const pl = pipIds.map(tile); [...pip.children].forEach(c => { if (!pl.includes(c)) c.remove(); }); pl.forEach(t => pip.appendChild(t));
  if (!others.length && !G.vzoom) box.insertAdjacentHTML('beforeend', '');
  for (const [mid, t] of G.vtiles) if (!ids.includes(mid)) { t.remove(); G.vtiles.delete(mid); }
}

/* ---------- notifications (quand le jeu n'est pas à l'écran : autre appli, autre onglet, écran éteint) ---------- */
function notifPrefs() { const e = G && entry(G.gid); return Object.assign({}, P.notif || {}, (e && e.notif) || {}); }
function notify(title, body, tag) {
  const hash = `#/g/${G.gid}/jeu`;
  /* appli Android : c'est elle qui affiche la notification si l'écran du jeu n'est pas visible */
  if (window.SPCApp && SPCApp.notify) { try { SPCApp.notify(title, body, tag, hash); } catch (e) {} return; }
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const opt = { body, tag, icon: 'img/icon-192.png', badge: 'img/icon-192.png', renotify: true, data: { url: location.origin + location.pathname + hash } };
  /* sur téléphone, les navigateurs n'affichent les notifications que par le service worker */
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(r => { if (r) r.showNotification(title, opt); else { try { new Notification(title, opt); } catch (e) {} } }).catch(() => {});
  else { try { new Notification(title, opt); } catch (e) {} }
}
function notifyTurn(v) {
  const me = mySeat(), my = v && me >= 0 && v.turn === me && ['bid', 'play', 'surco'].includes(v.phase), key = v ? `${v.round}:${v.phase}:${v.seq}` : '';
  if (my && !G.wasTurn && notifPrefs().turn) notify('À toi de jouer !', `${G.M.meta ? G.M.meta.title : 'Simply Play Cards'} · ${v.phase === 'play' ? 'joue une carte' : 'à toi d’annoncer'}`, 'turn-' + G.gid);
  G.wasTurn = my; void key;
}
function notifyMsg(c) { if (notifPrefs().msg) { const m = G.M.members.find(x => x.id === c.mid); notify(`${m ? m.name : 'Message'} (${G.M.meta ? G.M.meta.title : ''})`, c.t, 'msg-' + G.gid); } }
