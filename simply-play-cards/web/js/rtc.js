// Simply Play Cards — audio et vidéo entre joueurs (WebRTC, sans serveur relais).
// Chaque joueur qui active l'audio se connecte directement aux autres joueurs actifs (maillage, 4 à 6 liaisons au plus).
// Le serveur du jeu ne relaie que les messages de connexion (offre, réponse, candidats) via /rtc et la synchronisation.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export class Voice {
  /** send(to, d) : envoie un message de connexion ; onChange() : un flux a changé (repeindre les vidéos) */
  constructor(me, send, onChange) {
    this.me = me; this.send = send; this.onChange = onChange;
    this.on = false; this.mic = true; this.cam = false; this.local = null; this.peers = new Map(); this.remote = new Map(); this.audioEls = new Map(); this.err = '';
  }
  get supported() { return !!(window.RTCPeerConnection); }
  get canCapture() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext); }

  /** Active l'audio (et la caméra si cam). Sans micro possible (page non sécurisée), on écoute seulement. */
  async start(cam) {
    this.err = ''; this.cam = !!cam;
    if (this.canCapture) {
      try {
        this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: cam ? { width: { ideal: 240 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 }, facingMode: 'user' } : false });
      } catch (e) {
        if (cam) { try { this.local = await navigator.mediaDevices.getUserMedia({ audio: true }); this.cam = false; this.err = 'Caméra indisponible : audio seulement.'; } catch (e2) { this.local = null; } }
        if (!this.local) { this.err = e && e.name === 'NotAllowedError' ? 'Accès au micro refusé : tu entends les autres, mais ils ne t’entendent pas.' : 'Micro indisponible : tu entends les autres seulement.'; }
      }
    } else this.err = 'Micro indisponible sur cette page (connexion non sécurisée) : tu entends et vois les autres seulement.';
    if (this.local) this.local.getAudioTracks().forEach(t => t.enabled = this.mic);
    this.on = true; this.onChange(this.me);
  }
  stop() {
    this.on = false; for (const mid of [...this.peers.keys()]) this.drop(mid, true);
    if (this.local) this.local.getTracks().forEach(t => t.stop()); this.local = null; this.cam = false;
    for (const a of this.audioEls.values()) a.remove(); this.audioEls.clear(); this.remote.clear(); this.onChange(this.me);
  }
  setMic(on) { this.mic = on; if (this.local) this.local.getAudioTracks().forEach(t => t.enabled = on); }
  async setCam(on) {
    if (!this.on) return;
    if (on && this.canCapture) {
      try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 240 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 }, facingMode: 'user' } }); const t = s.getVideoTracks()[0];
        if (!this.local) this.local = new MediaStream(); this.local.getVideoTracks().forEach(x => { x.stop(); this.local.removeTrack(x); }); this.local.addTrack(t); this.cam = true; }
      catch (e) { this.err = 'Caméra indisponible.'; this.cam = false; }
    } else { if (this.local) this.local.getVideoTracks().forEach(x => { x.stop(); this.local.removeTrack(x); }); this.cam = false; }
    const vt = this.local && this.local.getVideoTracks()[0] || null;
    for (const p of this.peers.values()) { const tr = p.pc.getTransceivers().find(x => x.receiver.track && x.receiver.track.kind === 'video'); if (tr) { try { await tr.sender.replaceTrack(vt); } catch (e) {} } }
    this.onChange(this.me);
  }
  streamOf(mid) { return mid === this.me ? (this.cam && this.local) || null : this.remote.get(mid) || null; }
  hasVideo(mid) { const s = this.streamOf(mid); return !!(s && s.getVideoTracks().some(t => t.readyState === 'live' && !t.muted)); }
  speaking(mid) { const p = this.peers.get(mid); return !!(p && p.level > 0.04); }

  /** members : membres actifs (media > 0, en ligne) ; on se connecte à chacun, et on coupe les autres. */
  update(active) {
    if (!this.on || !this.supported) return;
    const want = new Set(active.filter(m => m !== this.me));
    for (const mid of [...this.peers.keys()]) if (!want.has(mid)) this.drop(mid, false);
    for (const mid of want) if (!this.peers.has(mid) && this.me < mid) this.call(mid);   // l'identifiant le plus petit appelle
  }
  pc(mid, k) {
    const pc = new RTCPeerConnection({ iceServers: ICE }), p = { pc, k, mid, level: 0, cands: [] }; this.peers.set(mid, p);
    pc.onicecandidate = e => { if (e.candidate) this.send(mid, { t: 'ice', k, c: e.candidate.toJSON() }); };
    pc.ontrack = e => {
      let s = this.remote.get(mid); if (!s) { s = new MediaStream(); this.remote.set(mid, s); }
      if (!s.getTracks().includes(e.track)) s.addTrack(e.track);
      e.track.onunmute = () => this.onChange(mid); e.track.onmute = () => this.onChange(mid); e.track.onended = () => this.onChange(mid);
      if (e.track.kind === 'audio') this.playAudio(mid, s);
      this.onChange(mid);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { this.drop(mid, false); if (this.on && this.me < mid) setTimeout(() => { if (this.on && !this.peers.has(mid)) this.call(mid); }, 3000); }
      this.onChange(mid);
    };
    return p;
  }
  async call(mid) {
    const k = Math.random().toString(36).slice(2, 10), p = this.pc(mid, k), pc = p.pc;
    const at = this.local && this.local.getAudioTracks()[0], vt = this.local && this.local.getVideoTracks()[0];
    const ta = pc.addTransceiver('audio', { direction: 'sendrecv' }), tv = pc.addTransceiver('video', { direction: 'sendrecv' });
    if (at) await ta.sender.replaceTrack(at); if (vt) await tv.sender.replaceTrack(vt);
    const o = await pc.createOffer(); await pc.setLocalDescription(o);
    this.send(mid, { t: 'offer', k, sdp: pc.localDescription.sdp });
  }
  async signal(from, d) {
    if (!this.on || !d || !d.t) { if (d && d.t === 'offer') this.send(from, { t: 'bye', k: d.k }); return; }
    let p = this.peers.get(from);
    try {
      if (d.t === 'offer') {
        if (p) this.drop(from, false);
        p = this.pc(from, d.k); const pc = p.pc;
        await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
        const at = this.local && this.local.getAudioTracks()[0], vt = this.local && this.local.getVideoTracks()[0];
        for (const tr of pc.getTransceivers()) { const kind = tr.receiver.track && tr.receiver.track.kind; tr.direction = 'sendrecv'; if (kind === 'audio' && at) await tr.sender.replaceTrack(at); if (kind === 'video' && vt) await tr.sender.replaceTrack(vt); }
        const a = await pc.createAnswer(); await pc.setLocalDescription(a);
        this.send(from, { t: 'answer', k: d.k, sdp: pc.localDescription.sdp });
        for (const c of p.cands) try { await pc.addIceCandidate(c); } catch (e) {} p.cands = [];
      } else if (d.t === 'answer') { if (p && p.k === d.k && p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }); for (const c of p.cands) try { await p.pc.addIceCandidate(c); } catch (e) {} p.cands = []; } }
      else if (d.t === 'ice') { if (p && p.k === d.k) { if (p.pc.remoteDescription) { try { await p.pc.addIceCandidate(d.c); } catch (e) {} } else p.cands.push(d.c); } }
      else if (d.t === 'bye') { if (p && p.k === d.k) this.drop(from, false); }
    } catch (e) { console.warn('rtc', e); }
  }
  drop(mid, bye) {
    const p = this.peers.get(mid); if (!p) return; this.peers.delete(mid);
    if (bye) this.send(mid, { t: 'bye', k: p.k }); try { p.pc.close(); } catch (e) {}
    const a = this.audioEls.get(mid); if (a) { a.remove(); this.audioEls.delete(mid); } this.remote.delete(mid); this.onChange(mid);
  }
  playAudio(mid, s) {
    let a = this.audioEls.get(mid); if (!a) { a = document.createElement('audio'); a.autoplay = true; a.setAttribute('playsinline', ''); a.hidden = true; document.body.appendChild(a); this.audioEls.set(mid, a); }
    if (a.srcObject !== s) a.srcObject = s;
    const pr = a.play(); if (pr) pr.catch(() => { this.blocked = true; this.onChange(mid); });
  }
  /** après un geste de l'utilisateur, relance le son bloqué par le navigateur */
  resume() { this.blocked = false; for (const a of this.audioEls.values()) a.play().catch(() => { this.blocked = true; }); }
}
