// Simply Play Cards — éditeur d'image (avatar rond ou dos de carte) avec les gestes habituels :
// un doigt = déplacer, deux doigts = zoomer et tourner, molette = zoomer ; boutons quart de tour, miroir ; réglages luminosité, contraste, saturation.
import { $, sheet, closeSheet, icon, IC, toast } from './util.js';

export function pickImage() {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => { const f = i.files && i.files[0]; if (!f) return res(null); const u = URL.createObjectURL(f), im = new Image(); im.onload = () => res(im); im.onerror = () => { toast('Image illisible'); res(null); }; im.src = u; };
    i.click();
  });
}

/* kind : 'avatar' (rond, 256×256) ou 'back' (dos de carte, 300×432). Renvoie une image data:… JPEG, ou null si annulé. */
export function editImage(im, kind) {
  return new Promise(resolve => {
    const OW = kind === 'avatar' ? 256 : 300, OH = kind === 'avatar' ? 256 : 432;
    const E = { x: 0, y: 0, s: 1, r: 0, m: 1, b: 100, c: 100, sat: 100 };
    const base = () => Math.max(OW / im.width, OH / im.height);
    let done = false;
    sheet(`<h2>${kind === 'avatar' ? 'Ton avatar' : 'Dos des cartes'}</h2><div class=m>Un doigt pour déplacer, deux doigts pour zoomer et tourner.</div>
     <div class=edw><canvas id=edc width="${OW * 2}" height="${OH * 2}" class="${kind === 'avatar' ? 'round' : 'cardr'}" aria-label="Aperçu de l’image"></canvas></div>
     <div class=edt><button class=ic data-e=rl aria-label="Tourner à gauche">${icon(IC.rot)}</button><button class=ic data-e=rr aria-label="Tourner à droite">${icon(IC.rotr)}</button><button class=ic data-e=mi aria-label="Miroir">${icon(IC.flip)}</button><button class=ic data-e=z0 aria-label="Recadrer comme au départ">${icon(IC.zoomr)}</button></div>
     <label class=lab for=edz>Zoom</label><input type=range id=edz min="0.5" max="5" step="0.01" value="1">
     <label class=lab for=edb>Luminosité</label><input type=range id=edb min="50" max="160" value="100">
     <label class=lab for=edk>Contraste</label><input type=range id=edk min="50" max="160" value="100">
     <label class=lab for=eds>Saturation</label><input type=range id=eds min="0" max="200" value="100">
     <div class=acts style="margin-top:14px"><button class=b id=edno>Annuler</button><button class="b p" id=edok>Utiliser</button></div>`, { full: true, lock: true, onClose: () => { if (!done) resolve(null); } });
    const cv = $('#edc'), cx = cv.getContext('2d'), K = 2;
    function draw(ctx, w, h, k) {
      ctx.save(); ctx.fillStyle = '#222'; ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2 + E.x * k, h / 2 + E.y * k); ctx.rotate(E.r); ctx.scale(E.m * E.s * base() * k, E.s * base() * k);
      ctx.drawImage(im, -im.width / 2, -im.height / 2); ctx.restore();
    }
    const paint = () => { draw(cx, cv.width, cv.height, K); cv.style.filter = `brightness(${E.b}%) contrast(${E.c}%) saturate(${E.sat}%)`; $('#edz').value = E.s; };
    paint();
    // gestes
    const P = new Map(); let g0 = null;
    const pos = e => { const r = cv.getBoundingClientRect(), k = OW / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    const snapG = () => { const p = [...P.values()]; if (p.length >= 2) { const [a, b] = p; g0 = { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: E.s, r: E.r, x: E.x, y: E.y }; } else if (p.length === 1) g0 = { px: p[0].x, py: p[0].y, x: E.x, y: E.y }; else g0 = null; };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, pos(e)); snapG(); });
    cv.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId) || !g0) return; P.set(e.pointerId, pos(e)); const p = [...P.values()];
      if (p.length >= 2 && g0.d) { const [a, b] = p, d = Math.hypot(b.x - a.x, b.y - a.y), an = Math.atan2(b.y - a.y, b.x - a.x); E.s = Math.max(.3, Math.min(8, g0.s * d / g0.d)); E.r = g0.r + an - g0.a; E.x = g0.x + (a.x + b.x) / 2 - g0.mx; E.y = g0.y + (a.y + b.y) / 2 - g0.my; }
      else if (p.length === 1 && g0.px != null) { E.x = g0.x + p[0].x - g0.px; E.y = g0.y + p[0].y - g0.py; }
      paint();
    });
    const up = e => { P.delete(e.pointerId); snapG(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); E.s = Math.max(.3, Math.min(8, E.s * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); paint(); }, { passive: false });
    $('#sh').querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const k = b.dataset.e; if (k === 'rl') E.r -= Math.PI / 2; if (k === 'rr') E.r += Math.PI / 2; if (k === 'mi') E.m *= -1; if (k === 'z0') Object.assign(E, { x: 0, y: 0, s: 1, r: 0, m: 1 }); paint(); });
    $('#edz').oninput = e => { E.s = +e.target.value; paint(); };
    $('#edb').oninput = e => { E.b = +e.target.value; paint(); };
    $('#edk').oninput = e => { E.c = +e.target.value; paint(); };
    $('#eds').oninput = e => { E.sat = +e.target.value; paint(); };
    $('#edno').onclick = () => closeSheet();
    $('#edok').onclick = () => {
      const o = document.createElement('canvas'); o.width = OW; o.height = OH; const ox = o.getContext('2d'); draw(ox, OW, OH, 1);
      // retouche appliquée pixel par pixel (fonctionne aussi là où le filtre de canvas n'existe pas)
      if (E.b !== 100 || E.c !== 100 || E.sat !== 100) {
        const d = ox.getImageData(0, 0, OW, OH), a = d.data, br = E.b / 100, ct = E.c / 100, sa = E.sat / 100;
        for (let i = 0; i < a.length; i += 4) {
          let r = a[i] * br, g = a[i + 1] * br, b = a[i + 2] * br;
          r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
          const l = .299 * r + .587 * g + .114 * b; r = l + (r - l) * sa; g = l + (g - l) * sa; b = l + (b - l) * sa;
          a[i] = r < 0 ? 0 : r > 255 ? 255 : r; a[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g; a[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        }
        ox.putImageData(d, 0, 0);
      }
      let q = .86, url = o.toDataURL('image/jpeg', q); while (url.length > 85000 && q > .4) { q -= .1; url = o.toDataURL('image/jpeg', q); }
      done = true; closeSheet(); resolve(url);
    };
  });
}
