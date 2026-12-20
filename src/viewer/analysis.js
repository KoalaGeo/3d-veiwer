// Virtual borehole and cross-section computation, straight from the layer grids.
// Pure functions: no DOM, no three.js, so they are unit-tested in Node.

/**
 * @typedef {Object} AnalysisLayer
 * @property {number|string} id
 * @property {string} label
 * @property {string} color      CSS colour
 * @property {number} weight     stratigraphic order (lower = younger / higher in the GVS)
 * @property {string} [group]
 * @property {{sample(x:number,y:number):{top:number,base:number}|null, dx:number}} grid
 */

const MIN_THICKNESS = 1e-3; // metres; thinner intervals are treated as absent

/**
 * Virtual borehole: the layers met by a vertical line at (x, y), top-down.
 * @param {AnalysisLayer[]} layers
 * @returns {{x:number, y:number, groundLevel:number|null, intervals:Array<{
 *   id:any,label:string,color:string,group?:string,top:number,base:number,thickness:number,
 *   depthTop:number,depthBase:number}>}}
 */
export function computeBorehole(layers, x, y) {
  const hits = [];
  for (const layer of layers) {
    if (!layer.grid) continue;
    const s = layer.grid.sample(x, y);
    if (!s || !(s.top - s.base > MIN_THICKNESS)) continue;
    hits.push({ layer, top: s.top, base: s.base });
  }
  hits.sort((a, b) => b.top - a.top || a.layer.weight - b.layer.weight);
  const groundLevel = hits.length ? hits[0].top : null;
  return {
    x, y, groundLevel,
    intervals: hits.map(({ layer, top, base }) => ({
      id: layer.id, label: layer.label, color: layer.color, group: layer.group,
      top: round(top), base: round(base), thickness: round(top - base),
      depthTop: round(groundLevel - top), depthBase: round(groundLevel - base),
    })),
  };
}

/**
 * Sample positions along a polyline. Every vertex is included so kinks are exact.
 * @param {Array<[number, number]>} points map coordinates
 * @param {number} step target spacing (m)
 * @param {number} [maxSamples]
 */
export function samplePolyline(points, step, maxSamples = 6000) {
  if (points.length < 2) throw new Error('a section needs at least two points');
  const segLen = [];
  let total = 0;
  for (let k = 1; k < points.length; k++) {
    const l = Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
    segLen.push(l);
    total += l;
  }
  if (total <= 0) throw new Error('section line has zero length');
  const st = Math.max(step, total / maxSamples);
  const d = [], xs = [], ys = [], vertexAt = [0];
  let acc = 0;
  for (let k = 0; k < segLen.length; k++) {
    const [x0, y0] = points[k];
    const [x1, y1] = points[k + 1];
    const L = segLen[k];
    const m = Math.max(1, Math.ceil(L / st));
    for (let q = 0; q < m; q++) {
      const t = q / m;
      d.push(acc + t * L);
      xs.push(x0 + t * (x1 - x0));
      ys.push(y0 + t * (y1 - y0));
    }
    acc += L;
    vertexAt.push(acc);
  }
  const last = points[points.length - 1];
  d.push(total); xs.push(last[0]); ys.push(last[1]);
  return { d: Float64Array.from(d), x: Float64Array.from(xs), y: Float64Array.from(ys), length: total, vertexAt };
}

/**
 * Cross-section along a polyline.
 * @param {AnalysisLayer[]} layers
 * @param {Array<[number, number]>} points
 * @param {{step?:number, maxSamples?:number}} [opts]
 */
export function computeSection(layers, points, opts = {}) {
  const loaded = layers.filter((l) => l.grid);
  const minCell = Math.min(...loaded.map((l) => l.grid.dx), Infinity);
  const step = opts.step ?? (Number.isFinite(minCell) ? minCell / 2 : 10);
  const line = samplePolyline(points, step, opts.maxSamples);
  const N = line.d.length;
  let zMin = Infinity, zMax = -Infinity;
  const out = [];
  for (const layer of loaded) {
    const top = new Float32Array(N).fill(NaN);
    const base = new Float32Array(N).fill(NaN);
    let any = false;
    for (let k = 0; k < N; k++) {
      const s = layer.grid.sample(line.x[k], line.y[k]);
      if (!s || !(s.top - s.base > MIN_THICKNESS)) continue;
      top[k] = s.top;
      base[k] = s.base;
      any = true;
      if (s.base < zMin) zMin = s.base;
      if (s.top > zMax) zMax = s.top;
    }
    if (any) out.push({ id: layer.id, label: layer.label, color: layer.color, weight: layer.weight, group: layer.group, top, base, runs: runsOf(top) });
  }
  return { points, ...line, layers: out, zMin, zMax };
}

/** Contiguous [start, end] index ranges where values are present. */
export function runsOf(values) {
  const runs = [];
  let start = -1;
  for (let k = 0; k <= values.length; k++) {
    const ok = k < values.length && !Number.isNaN(values[k]);
    if (ok && start < 0) start = k;
    if (!ok && start >= 0) { runs.push([start, k - 1]); start = -1; }
  }
  return runs;
}

/** Which layer of a computed section contains elevation z at sample k (topmost wins). */
export function layerAtSection(section, k, z) {
  let best = null;
  for (const l of section.layers) {
    const t = l.top[k], b = l.base[k];
    if (!Number.isNaN(t) && z <= t && z >= b && (!best || t > best.top[k])) best = l;
  }
  return best;
}

/** CSV text for a borehole. */
export function boreholeCsv(bh) {
  const rows = [['easting', 'northing', 'unit', 'top_mOD', 'base_mOD', 'thickness_m', 'depth_top_m', 'depth_base_m']];
  for (const r of bh.intervals) rows.push([bh.x.toFixed(1), bh.y.toFixed(1), r.label, r.top, r.base, r.thickness, r.depthTop, r.depthBase]);
  return toCsv(rows);
}

/** CSV text for a section: one row per sample, top/base columns per layer. */
export function sectionCsv(sec) {
  const header = ['distance_m', 'easting', 'northing'];
  for (const l of sec.layers) header.push(`${l.label} top_mOD`, `${l.label} base_mOD`);
  const rows = [header];
  for (let k = 0; k < sec.d.length; k++) {
    const row = [sec.d[k].toFixed(1), sec.x[k].toFixed(1), sec.y[k].toFixed(1)];
    for (const l of sec.layers) row.push(fmt(l.top[k]), fmt(l.base[k]));
    rows.push(row);
  }
  return toCsv(rows);
}

function fmt(v) { return Number.isNaN(v) ? '' : v.toFixed(2); }
function round(v) { return Math.round(v * 100) / 100; }
function toCsv(rows) {
  return rows.map((r) => r.map((c) => {
    const s = String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n') + '\n';
}
