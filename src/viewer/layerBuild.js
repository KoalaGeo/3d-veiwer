// One layer's sparse grid, the cell indices for the columns view, and the smooth closed mesh
// (top, base and side walls). Pure functions with typed-array output, so they run in a Web
// Worker and in Node tests.
//
// Each record [i, j, top, base] is a cell centred at (origin.x + i * size.x, origin.y + j * size.y)
// and size.x by size.y wide, as the Geo3D viewer draws it.
//
// Local 3D frame (three.js, Y up):  X = x - cx,  Y = z (elevation, m),  Z = -(y - cy)
// so map north points to -Z, and vertical exaggeration is a scale on Y.

/**
 * Grid and (optionally) the smooth mesh for one layer.
 * @param {ArrayLike<number>} flat  [i, j, top, base, ...]
 * @param {[number, number]} origin  centre of cell (0,0), map coordinates
 * @param {[number, number]} size    cell size
 * @param {[number, number]} centre  map coordinates of the local frame origin
 * @param {{mesh?: boolean}} [opts]  mesh: false skips the smooth mesh (cells view draws from the grid)
 */
export function buildLayer(flat, origin, size, centre, { mesh = true } = {}) {
  const grid = buildGrid(flat, origin, size);
  return { grid, mesh: mesh ? meshFromGrid(grid, centre) : null };
}

/**
 * Sparse grid: cells stored as runs of consecutive i per row j, with top and base per cell.
 * @param {ArrayLike<number>} flat  [i, j, top, base, ...]
 */
export function buildGrid(flat, origin, size) {
  const n = Math.floor(flat.length / 4);
  if (n === 0) throw new Error('layer has no cells');
  const [ox, oy] = origin;
  const [dx, dy] = size;

  let iMin = Infinity, iMax = -Infinity, jMin = Infinity, jMax = -Infinity;
  let zMin = Infinity, zMax = -Infinity;
  for (let k = 0; k < n; k++) {
    const i = flat[4 * k], j = flat[4 * k + 1], t = flat[4 * k + 2], b = flat[4 * k + 3];
    if (!Number.isFinite(i) || !Number.isFinite(j) || !Number.isFinite(t) || !Number.isFinite(b)) {
      throw new Error(`invalid value in cell ${k}`);
    }
    if (i < iMin) iMin = i; if (i > iMax) iMax = i;
    if (j < jMin) jMin = j; if (j > jMax) jMax = j;
    if (b < zMin) zMin = b; if (t > zMax) zMax = t;
  }
  const w = iMax - iMin + 1;
  const h = jMax - jMin + 1;

  // Transient dense index (one Int32 per bounding-box cell) used for ordering.
  const dense = new Int32Array(w * h).fill(-1);
  for (let k = 0; k < n; k++) {
    dense[(flat[4 * k + 1] - jMin) * w + (flat[4 * k] - iMin)] = k;
  }

  // Sorted (row-major) cell order -> sparse runs.
  const top = new Float32Array(n);
  const base = new Float32Array(n);
  const rowStart = new Int32Array(h + 1);
  const runsI0 = [], runsLen = [], runsOff = [];
  let s = 0;
  for (let r = 0; r < h; r++) {
    rowStart[r] = runsI0.length;
    let inRun = false;
    for (let c = 0; c < w; c++) {
      const k = dense[r * w + c];
      if (k >= 0) {
        if (!inRun) { runsI0.push(iMin + c); runsLen.push(0); runsOff.push(s); inRun = true; }
        runsLen[runsLen.length - 1]++;
        top[s] = flat[4 * k + 2];
        base[s] = flat[4 * k + 3];
        s++;
      } else inRun = false;
    }
  }
  rowStart[h] = runsI0.length;

  return {
    ox, oy, dx, dy, j0: jMin, h, iMin, iMax,
    rowStart, runI0: Int32Array.from(runsI0), runLen: Int32Array.from(runsLen), runOff: Int32Array.from(runsOff),
    top, base, count: n, zMin, zMax,
  };
}

/**
 * Per-cell (i - iMin, j - j0) pairs in storage order, for drawing each cell as an instanced
 * column. Uint16 when the grid fits (4 bytes per cell), otherwise Float32.
 * @param {ReturnType<typeof buildGrid>} grid
 */
export function cellIndices(grid) {
  const { rowStart, runI0, runLen, runOff, h, iMin, iMax, count } = grid;
  const ij = iMax - iMin < 65536 && h <= 65536 ? new Uint16Array(count * 2) : new Float32Array(count * 2);
  for (let r = 0; r < h; r++) {
    for (let q = rowStart[r]; q < rowStart[r + 1]; q++) {
      const c0 = runI0[q] - iMin;
      for (let k = 0, s = runOff[q]; k < runLen[q]; k++, s++) { ij[2 * s] = c0 + k; ij[2 * s + 1] = r; }
    }
  }
  return ij;
}

/**
 * Smooth, closed triangle mesh (top, base and side walls) through the cell centres.
 * Cells with too few neighbours to form a triangle are not drawn (see the cells view).
 * @param {ReturnType<typeof buildGrid>} grid
 * @param {[number, number]} centre  map coordinates of the local frame origin
 */
export function meshFromGrid(grid, centre) {
  const { ox, oy, dx, dy, iMin, iMax, j0: jMin, h, rowStart, runI0, runLen, runOff, top, base, count: n } = grid;
  const [cx, cy] = centre;
  const w = iMax - iMin + 1;
  const sortedOf = new Int32Array(w * h).fill(-1); // dense position -> sorted index
  for (let r = 0; r < h; r++) {
    for (let q = rowStart[r]; q < rowStart[r + 1]; q++) {
      const c0 = runI0[q] - iMin;
      for (let k = 0; k < runLen[q]; k++) sortedOf[r * w + c0 + k] = runOff[q] + k;
    }
  }
  return buildMesh();

  function buildMesh() {
    const at = (c, r) => (c < 0 || r < 0 || c >= w || r >= h ? -1 : sortedOf[r * w + c]);

    // Pass 1: triangles of the top surface (counter-clockwise seen from above) and edge use counts.
    // Edge arrays are indexed by the node at their lower-left: H (c,r)-(c+1,r), V (c,r)-(c,r+1),
    // D1 diagonal (c,r)-(c+1,r+1), D2 diagonal (c+1,r)-(c,r+1).
    const hCnt = new Uint8Array(w * h), vCnt = new Uint8Array(w * h);
    const d1Cnt = new Uint8Array(w * h), d2Cnt = new Uint8Array(w * h);
    let triCount = 0;
    const triBuf = new Int32Array(Math.max(1, (w - 1) * (h - 1) * 2) * 3);
    const triEdges = new Int32Array(triBuf.length * 2); // per edge: type*... encoded as [type, cell]
    const addTri = (p, q, r2, e1t, e1c, e2t, e2c, e3t, e3c) => {
      const o = triCount * 3;
      triBuf[o] = p; triBuf[o + 1] = q; triBuf[o + 2] = r2;
      const e = triCount * 6;
      triEdges[e] = e1t; triEdges[e + 1] = e1c; triEdges[e + 2] = e2t; triEdges[e + 3] = e2c; triEdges[e + 4] = e3t; triEdges[e + 5] = e3c;
      triCount++;
    };
    const H = 0, V = 1, D1 = 2, D2 = 3;
    const cnt = [hCnt, vCnt, d1Cnt, d2Cnt];
    for (let r = 0; r < h - 1; r++) {
      for (let c = 0; c < w - 1; c++) {
        const a = at(c, r), b = at(c + 1, r), cc = at(c, r + 1), d = at(c + 1, r + 1);
        const present = (a >= 0) + (b >= 0) + (cc >= 0) + (d >= 0);
        if (present < 3) continue;
        const k = r * w + c;
        if (present === 4) {
          addTri(a, b, d, H, k, V, k + 1, D1, k);
          addTri(a, d, cc, D1, k, H, k + w, V, k);
        } else if (d < 0) {
          addTri(a, b, cc, H, k, D2, k, V, k);
        } else if (a < 0) {
          addTri(b, d, cc, V, k + 1, H, k + w, D2, k);
        } else if (b < 0) {
          addTri(a, d, cc, D1, k, H, k + w, V, k);
        } else {
          addTri(a, b, d, H, k, V, k + 1, D1, k);
        }
      }
    }
    for (let t = 0; t < triCount; t++) {
      const e = t * 6;
      cnt[triEdges[e]][triEdges[e + 1]]++;
      cnt[triEdges[e + 2]][triEdges[e + 3]]++;
      cnt[triEdges[e + 4]][triEdges[e + 5]]++;
    }
    let boundary = 0;
    for (let t = 0; t < triCount * 3; t++) {
      if (cnt[triEdges[2 * t]][triEdges[2 * t + 1]] === 1) boundary++;
    }

    const nodeVerts = 2 * n;
    const vertCount = nodeVerts + boundary * 4;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Int8Array(vertCount * 3);
    const index = new Uint32Array(triCount * 6 + boundary * 6);

    // Node positions: top vertex s, base vertex n + s.
    const xs = new Float32Array(n), zs = new Float32Array(n);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const si = sortedOf[r * w + c];
        if (si < 0) continue;
        xs[si] = ox + (iMin + c) * dx - cx;
        zs[si] = -(oy + (jMin + r) * dy - cy);
      }
    }
    const put = (vi, x, y, z) => { positions[vi * 3] = x; positions[vi * 3 + 1] = y; positions[vi * 3 + 2] = z; };
    for (let si = 0; si < n; si++) {
      put(si, xs[si], top[si], zs[si]);
      put(n + si, xs[si], base[si], zs[si]);
    }

    // Smooth normals from central differences on each surface.
    const grad = (arr, c, r) => {
      const v = arr[at(c, r)];
      const xl = at(c - 1, r), xr = at(c + 1, r), yd = at(c, r - 1), yu = at(c, r + 1);
      let gx = 0, gy = 0;
      if (xl >= 0 && xr >= 0) gx = (arr[xr] - arr[xl]) / (2 * dx);
      else if (xr >= 0) gx = (arr[xr] - v) / dx;
      else if (xl >= 0) gx = (v - arr[xl]) / dx;
      if (yd >= 0 && yu >= 0) gy = (arr[yu] - arr[yd]) / (2 * dy);
      else if (yu >= 0) gy = (arr[yu] - v) / dy;
      else if (yd >= 0) gy = (v - arr[yd]) / dy;
      return [gx, gy];
    };
    const putNormal = (vi, x, y, z) => {
      const l = Math.hypot(x, y, z) || 1;
      normals[vi * 3] = Math.round((x / l) * 127);
      normals[vi * 3 + 1] = Math.round((y / l) * 127);
      normals[vi * 3 + 2] = Math.round((z / l) * 127);
    };
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const si = sortedOf[r * w + c];
        if (si < 0) continue;
        // Upward normal of Y = f(X, Z) with X = x, Z = -y: (-dz/dx, 1, dz/dy)
        const [tx, ty] = grad(top, c, r);
        putNormal(si, -tx, 1, ty);
        const [bx, by] = grad(base, c, r);
        putNormal(n + si, bx, -1, -by);
      }
    }

    let ii = 0;
    for (let t = 0; t < triCount; t++) {
      const p = triBuf[t * 3], q = triBuf[t * 3 + 1], r2 = triBuf[t * 3 + 2];
      index[ii++] = p; index[ii++] = q; index[ii++] = r2;            // top, CCW from above
      index[ii++] = n + p; index[ii++] = n + r2; index[ii++] = n + q; // base, reversed
    }

    // Side walls on boundary edges. Wall vertices are separate from the top/base vertices so
    // the rim stays sharp, but each wall normal is averaged with the neighbouring wall facets
    // (per boundary node) so the stair-stepped raster outline shades smoothly.
    const wallN = new Float32Array(n * 2); // accumulated outward normal (x, z) per node
    const forEachBoundaryEdge = (fn) => {
      for (let t = 0; t < triCount; t++) {
        for (let e = 0; e < 3; e++) {
          const type = triEdges[t * 6 + e * 2], cell = triEdges[t * 6 + e * 2 + 1];
          if (cnt[type][cell] !== 1) continue;
          fn(triBuf[t * 3 + e], triBuf[t * 3 + ((e + 1) % 3)]);
        }
      }
    };
    forEachBoundaryEdge((p, q) => {
      // Interior lies to the left of p->q (CCW), so outward is (-ez, 0, ex).
      const ex = xs[q] - xs[p], ez = zs[q] - zs[p];
      const l = Math.hypot(ex, ez) || 1;
      wallN[p * 2] += -ez / l; wallN[p * 2 + 1] += ex / l;
      wallN[q * 2] += -ez / l; wallN[q * 2 + 1] += ex / l;
    });
    let wv = nodeVerts;
    forEachBoundaryEdge((p, q) => {
      const v0 = wv;
      put(v0, xs[p], top[p], zs[p]);
      put(v0 + 1, xs[q], top[q], zs[q]);
      put(v0 + 2, xs[q], base[q], zs[q]);
      put(v0 + 3, xs[p], base[p], zs[p]);
      putNormal(v0, wallN[p * 2], 0, wallN[p * 2 + 1]);
      putNormal(v0 + 3, wallN[p * 2], 0, wallN[p * 2 + 1]);
      putNormal(v0 + 1, wallN[q * 2], 0, wallN[q * 2 + 1]);
      putNormal(v0 + 2, wallN[q * 2], 0, wallN[q * 2 + 1]);
      index[ii++] = v0; index[ii++] = v0 + 3; index[ii++] = v0 + 2;
      index[ii++] = v0; index[ii++] = v0 + 2; index[ii++] = v0 + 1;
      wv += 4;
    });
    return { positions, normals, index, triangles: index.length / 3, boundaryEdges: boundary };
  }
}

/**
 * Parse a Geo3D text grid (.g3d, JSON array). Throws a readable error on corrupt files
 * (e.g. a file of NUL bytes).
 * @param {string} text
 */
export function parseG3dText(text) {
  const trimmed = text.replace(/^[\s\u0000]+/, '');
  if (!trimmed.startsWith('[')) {
    throw new Error(trimmed.length === 0 ? 'file is empty or contains only NUL bytes' : 'not a Geo3D text grid (expected a JSON array)');
  }
  const arr = JSON.parse(trimmed);
  if (!Array.isArray(arr) || arr.length % 4 !== 0) throw new Error('grid array length is not a multiple of 4');
  return arr;
}
