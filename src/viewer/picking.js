// Picking by marching a ray through the layer grids (no triangle raycasting needed, so the
// mesh arrays can be dropped from CPU memory once uploaded to the GPU).

/**
 * @param {{origin:{x,y,z}, direction:{x,y,z}}} ray  world-space ray (three.js frame)
 * @param {object} opts
 * @param {Array<{grid:any, id:any}>} opts.layers  pickable layers (visible, loaded)
 * @param {number} opts.ve       vertical exaggeration (world Y = z * ve)
 * @param {[number, number]} opts.centre  map coords of the local origin
 * @param {{xmin,xmax,ymin,ymax,zmin,zmax}} opts.box  model-space box to search (bbox ∩ slice box)
 * @param {(x:number,y:number,z:number)=>boolean} [opts.keep]  extra clip test (e.g. section cut)
 * @param {number} opts.step     horizontal step in metres
 * @param {boolean} [opts.smooth]  pick the smooth surfaces (sampleSmooth) instead of the cells
 * @returns {{x:number,y:number,z:number,layer:any}|null}
 */
export function pickRay(ray, { layers, ve, centre, box, keep, step, smooth = false }) {
  if (!layers.length) return null;
  const [cx, cy] = centre;
  // Ray in model (map) coordinates: x = X + cx, y = -Z + cy, z = Y / ve
  const o = [ray.origin.x + cx, -ray.origin.z + cy, ray.origin.y / ve];
  const d = [ray.direction.x, -ray.direction.z, ray.direction.y / ve];

  // Slab intersection with the search box.
  let t0 = 0, t1 = Infinity;
  const lo = [box.xmin, box.ymin, box.zmin];
  const hi = [box.xmax, box.ymax, box.zmax];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) {
      if (o[a] < lo[a] || o[a] > hi[a]) return null;
      continue;
    }
    let ta = (lo[a] - o[a]) / d[a];
    let tb = (hi[a] - o[a]) / d[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }

  const horiz = Math.hypot(d[0], d[1]);
  const vert = Math.abs(d[2]);
  // Step so that neither the horizontal move nor the vertical move skips a thin layer.
  const dtH = horiz > 1e-12 ? step / horiz : Infinity;
  const dtV = vert > 1e-12 ? Math.max(0.25, (box.zmax - box.zmin) / 400) / vert : Infinity;
  let dt = Math.min(dtH, dtV);
  if (!Number.isFinite(dt)) dt = (t1 - t0) / 2;
  const maxSteps = 20000;
  if ((t1 - t0) / dt > maxSteps) dt = (t1 - t0) / maxSteps;

  const ext = layers.map((l) => l.grid.extent());
  const at = (t) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  const hitAt = (p) => {
    if (keep && !keep(p[0], p[1], p[2])) return null;
    let best = null;
    let bestTop = -Infinity;
    for (let k = 0; k < layers.length; k++) {
      const e = ext[k];
      if (p[0] < e.xmin - 1e-6 || p[0] > e.xmax + 1e-6 || p[1] < e.ymin - 1e-6 || p[1] > e.ymax + 1e-6) continue;
      const s = smooth ? layers[k].grid.sampleSmooth(p[0], p[1]) : layers[k].grid.sample(p[0], p[1]);
      if (s && p[2] <= s.top && p[2] >= s.base && s.top > bestTop) { best = layers[k]; bestTop = s.top; }
    }
    return best;
  };

  let prevT = t0;
  for (let t = t0; t <= t1 + 1e-9; t += dt) {
    const p = at(t);
    const layer = hitAt(p);
    if (layer) {
      // Refine the entry point between the previous (empty) sample and this one.
      let a = prevT, b = t, found = layer;
      for (let it = 0; it < 12 && b - a > 1e-6; it++) {
        const m = (a + b) / 2;
        const lm = hitAt(at(m));
        if (lm) { b = m; found = lm; } else a = m;
      }
      const q = at(b);
      return { x: q[0], y: q[1], z: q[2], layer: found };
    }
    prevT = t;
  }
  return null;
}
