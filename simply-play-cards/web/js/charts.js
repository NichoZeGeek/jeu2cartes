// Simply Play Cards — petits graphiques en SVG (sans bibliothèque) pour l'onglet Scores.
import { esc } from './util.js';

const nice = m => { if (m <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

/** courbes : labels = abscisses (manches), series = [{name, color, values, dash}] */
export function lineChart({ labels, series, big, yLabel, step }) {
  const W = big ? 640 : 300, H = big ? 380 : 320, L = big ? 46 : 34, R = 10, T = 12, B = big ? 34 : 26;
  const all = series.flatMap(s => s.values.filter(v => v != null)), max0 = Math.max(step ? 1 : 4, ...all), min0 = Math.min(0, ...all);
  const st = step || Math.max(1, nice((max0 - min0) / 4)), max = Math.ceil(max0 / st) * st, min = Math.floor(min0 / st) * st, n = Math.max(1, labels.length - 1);
  const X = i => L + (W - L - R) * (labels.length === 1 ? 0.5 : i / n), Y = v => T + (H - T - B) * (1 - (v - min) / ((max - min) || 1));
  let g = '';
  for (let v = min; v <= max + 1e-9; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class=cg${v === 0 ? ' z' : ''} /><text x="${L - 5}" y="${Y(v) + 4}" class=ct text-anchor=end>${Math.round(v)}</text>`;
  const every = Math.ceil(labels.length / (big ? 14 : 7));
  labels.forEach((l, i) => { if (i % every === 0 || i === labels.length - 1) g += `<text x="${X(i)}" y="${H - B + (big ? 18 : 15)}" class=ct text-anchor=middle>${esc(String(l))}</text>`; });
  const lines = series.map(s => {
    const pts = s.values.map((v, i) => v == null ? null : [X(i), Y(v)]), segs = []; let cur = [];
    pts.forEach(p => { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } }); if (cur.length) segs.push(cur);
    return segs.map(sg => `<polyline points="${sg.map(p => p.join(',')).join(' ')}" fill=none stroke="${s.color}" stroke-width="${big ? 3 : 2.4}" stroke-linejoin=round stroke-linecap=round${s.dash ? ' stroke-dasharray="6 4"' : ''} />`).join('')
      + pts.filter(Boolean).map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${big ? 3.6 : 2.6}" fill="${s.color}" />`).join('');
  }).join('');
  const leg = series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class=chart role=img aria-label="${esc(yLabel || 'graphique')}">${g}${lines}</svg><div class=cleg>${leg}</div>`;
}
/** camembert : slices = [{label, value, color}] */
export function pieChart(slices, big) {
  const S = big ? 300 : 170, r = S / 2 - 6, c = S / 2, tot = slices.reduce((a, x) => a + Math.max(0, x.value), 0);
  if (!tot) return `<div class="m cempty">Aucun point pour l’instant.</div>`;
  let a0 = -Math.PI / 2, paths = '';
  for (const x of slices) {
    const v = Math.max(0, x.value); if (!v) continue; const a1 = a0 + v / tot * Math.PI * 2;
    if (v === tot) paths += `<circle cx="${c}" cy="${c}" r="${r}" fill="${x.color}" />`;
    else { const large = a1 - a0 > Math.PI ? 1 : 0, p = a => [c + r * Math.cos(a), c + r * Math.sin(a)].map(z => z.toFixed(1)).join(' ');
      paths += `<path d="M${c} ${c}L${p(a0)}A${r} ${r} 0 ${large} 1 ${p(a1)}Z" fill="${x.color}" stroke="var(--card)" stroke-width="2" />`; }
    const am = (a0 + a1) / 2, pc = Math.round(v / tot * 100);
    if (pc >= 6) paths += `<text x="${c + r * 0.62 * Math.cos(am)}" y="${c + r * 0.62 * Math.sin(am) + 5}" class=cpt text-anchor=middle>${pc}%</text>`;
    a0 = a1;
  }
  const leg = slices.map(x => `<span><i style="background:${x.color}"></i>${esc(x.label)} <b>${Math.round(x.value)}</b></span>`).join('');
  return `<div class=piew><svg viewBox="0 0 ${S} ${S}" class="chart pie" role=img aria-label="répartition des points">${paths}</svg><div class="cleg col">${leg}</div></div>`;
}
