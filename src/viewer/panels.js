// SVG rendering of cross-sections and virtual borehole logs.
import { layerAtSection } from './analysis.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function el(tag, attrs = {}, ...children) {
  const isSvg = ['svg', 'g', 'path', 'line', 'rect', 'text', 'polyline', 'circle', 'title', 'tspan', 'defs', 'clipPath'].includes(tag);
  const node = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.setAttribute('class', v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

/** "Nice" axis ticks. */
export function ticks(min, max, approx = 6) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / approx;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= approx) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

export function fmtDist(m) {
  return m >= 10000 ? `${(m / 1000).toFixed(1)} km` : m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

/**
 * Render a section into an SVG element.
 * @param {ReturnType<import('./analysis.js').computeSection>} sec
 * @param {{width:number, height?:number, ve:number|'auto', onHover?:Function, onClick?:Function}} opts
 */
export function renderSectionSvg(sec, opts) {
  const W = Math.max(320, opts.width);
  const m = { l: 62, r: 18, t: 22, b: 40 };
  const pw = W - m.l - m.r;
  const pad = Math.max(2, (sec.zMax - sec.zMin) * 0.06);
  const z0 = sec.zMin - pad, z1 = sec.zMax + pad;
  const sx = pw / sec.length;
  let ve, ph;
  if (opts.ve === 'auto') {
    ph = (opts.height ?? 300) - m.t - m.b;
    ve = (ph / (z1 - z0)) / sx;
  } else {
    ve = opts.ve;
    ph = Math.min(4000, Math.max(80, (z1 - z0) * sx * ve));
  }
  const H = ph + m.t + m.b;
  const X = (d) => m.l + d * sx;
  const Y = (z) => m.t + (z1 - z) * (ph / (z1 - z0));

  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'section-svg', role: 'img', 'aria-label': 'Geological cross-section' });
  svg.append(el('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }));
  svg.append(el('defs', {}, el('clipPath', { id: 'plotclip' }, el('rect', { x: m.l, y: m.t, width: pw, height: ph }))));

  // grid + axes
  const grid = el('g', { class: 'grid' });
  for (const z of ticks(z0, z1, Math.max(3, Math.round(ph / 45)))) {
    grid.append(el('line', { x1: m.l, x2: m.l + pw, y1: Y(z), y2: Y(z), stroke: '#e3e7eb' }));
    grid.append(el('text', { x: m.l - 6, y: Y(z) + 4, 'text-anchor': 'end', class: 'tick', text: String(+z.toFixed(2)) }));
  }
  for (const d of ticks(0, sec.length, Math.max(3, Math.round(pw / 110)))) {
    grid.append(el('line', { x1: X(d), x2: X(d), y1: m.t, y2: m.t + ph, stroke: '#eef1f4' }));
    grid.append(el('text', { x: X(d), y: m.t + ph + 16, 'text-anchor': 'middle', class: 'tick', text: fmtDist(d) }));
  }
  svg.append(grid);
  if (z0 < 0 && z1 > 0) svg.append(el('line', { x1: m.l, x2: m.l + pw, y1: Y(0), y2: Y(0), stroke: '#9fb3c8', 'stroke-dasharray': '4 3' }));

  // layers: oldest first so younger units draw over them
  const body = el('g', { 'clip-path': 'url(#plotclip)' });
  const ordered = [...sec.layers].sort((a, b) => b.weight - a.weight);
  for (const l of ordered) {
    for (const [s, e] of l.runs) {
      let dPath = `M${X(sec.d[s]).toFixed(1)},${Y(l.top[s]).toFixed(1)}`;
      for (let k = s + 1; k <= e; k++) dPath += `L${X(sec.d[k]).toFixed(1)},${Y(l.top[k]).toFixed(1)}`;
      for (let k = e; k >= s; k--) dPath += `L${X(sec.d[k]).toFixed(1)},${Y(l.base[k]).toFixed(1)}`;
      body.append(el('path', { d: dPath + 'Z', fill: l.color, stroke: 'rgba(0,0,0,0.45)', 'stroke-width': 0.6, 'data-layer': l.id }, el('title', { text: l.label })));
    }
  }
  svg.append(body);

  // vertices A, B, C ...
  sec.vertexAt.forEach((d, k) => {
    const name = String.fromCharCode(65 + k);
    svg.append(el('line', { x1: X(d), x2: X(d), y1: m.t - 4, y2: m.t + ph, stroke: '#1f5f8b', 'stroke-dasharray': k === 0 || k === sec.vertexAt.length - 1 ? null : '3 3' }));
    svg.append(el('text', { x: X(d), y: m.t - 8, 'text-anchor': 'middle', class: 'vertex-label', text: name }));
  });

  svg.append(el('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'none', stroke: '#8a97a5' }));
  svg.append(el('text', { x: 14, y: m.t + ph / 2, transform: `rotate(-90 14 ${m.t + ph / 2})`, 'text-anchor': 'middle', class: 'axis-label', text: 'Elevation (m OD)' }));
  svg.append(el('text', { x: m.l + pw, y: H - 6, 'text-anchor': 'end', class: 'axis-label', text: `Distance along section · vertical exaggeration ×${ve >= 10 ? Math.round(ve) : ve.toFixed(1)}` }));

  // hover cursor
  const cursor = el('line', { y1: m.t, y2: m.t + ph, stroke: '#ff3b30', 'stroke-width': 1, visibility: 'hidden', 'pointer-events': 'none' });
  const dot = el('circle', { r: 4, fill: '#ff3b30', visibility: 'hidden', 'pointer-events': 'none' });
  svg.append(cursor, dot);
  const hit = el('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent', style: 'cursor: crosshair' });
  svg.append(hit);
  const at = (evt) => {
    const r = svg.getBoundingClientRect();
    const px = ((evt.clientX - r.left) * W) / r.width;
    const py = ((evt.clientY - r.top) * H) / r.height;
    const d = Math.min(sec.length, Math.max(0, (px - m.l) / sx));
    const z = z1 - ((py - m.t) * (z1 - z0)) / ph;
    let k = 0;
    // nearest sample (d is sorted)
    let lo = 0, hi = sec.d.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sec.d[mid] < d) lo = mid; else hi = mid; }
    k = d - sec.d[lo] < sec.d[hi] - d ? lo : hi;
    return { d, z, k, x: sec.x[k], y: sec.y[k], layer: layerAtSection(sec, k, z), px, py };
  };
  hit.addEventListener('pointermove', (evt) => {
    const a = at(evt);
    cursor.setAttribute('x1', a.px); cursor.setAttribute('x2', a.px); cursor.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', a.px); dot.setAttribute('cy', a.py); dot.setAttribute('visibility', 'visible');
    opts.onHover?.(a, evt);
  });
  hit.addEventListener('pointerleave', () => {
    cursor.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden');
    opts.onHover?.(null);
  });
  hit.addEventListener('click', (evt) => opts.onClick?.(at(evt), evt));
  return { svg, ve };
}

/** Graphic log for a virtual borehole. */
export function renderBoreholeSvg(bh, { height = 320, width = 150 } = {}) {
  const m = { l: 48, r: 8, t: 14, b: 14 };
  const ph = height - m.t - m.b;
  const top = bh.groundLevel;
  const bottom = bh.intervals.length ? bh.intervals[bh.intervals.length - 1].base : top - 1;
  const span = Math.max(top - bottom, 0.5);
  const Y = (z) => m.t + ((top - z) / span) * ph;
  const svg = el('svg', { width, height, viewBox: `0 0 ${width} ${height}`, class: 'borehole-svg', role: 'img', 'aria-label': 'Virtual borehole log' });
  svg.append(el('rect', { x: 0, y: 0, width, height, fill: '#fff' }));
  const colW = width - m.l - m.r;
  for (const iv of bh.intervals) {
    const y0 = Y(iv.top), y1 = Y(iv.base);
    svg.append(el('rect', { x: m.l, y: y0, width: colW, height: Math.max(0.5, y1 - y0), fill: iv.color, stroke: 'rgba(0,0,0,0.5)', 'stroke-width': 0.6 }, el('title', { text: `${iv.label}: ${iv.top} to ${iv.base} m OD (${iv.thickness} m)` })));
  }
  // elevation labels at boundaries, skipping crowded ones
  let lastY = -Infinity;
  const marks = [top, ...bh.intervals.map((iv) => iv.base)];
  for (const z of marks) {
    const y = Y(z);
    if (y - lastY < 11 && z !== marks[marks.length - 1]) continue;
    svg.append(el('line', { x1: m.l - 4, x2: m.l, y1: y, y2: y, stroke: '#555' }));
    svg.append(el('text', { x: m.l - 6, y: y + 4, 'text-anchor': 'end', class: 'tick', text: z.toFixed(1) }));
    lastY = y;
  }
  return svg;
}

export function download(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = el('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Serialise an inline SVG with its computed text styles. */
export function svgToString(svg) {
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', SVG_NS);
  const style = document.createElementNS(SVG_NS, 'style');
  style.textContent = 'text{font-family:system-ui,sans-serif;font-size:11px;fill:#334}.vertex-label{font-weight:700;fill:#1f5f8b}.axis-label{font-size:11px;fill:#556}';
  clone.insertBefore(style, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}
