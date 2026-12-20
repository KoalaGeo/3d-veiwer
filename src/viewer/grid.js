// Sparse storage and sampling of one gridded geological layer (top & base elevation per cell).
//
// Geo3D "sgrid" layers (format "geus") are flat arrays [i, j, top, base, i, j, top, base, ...]
// where node (i, j) sits at (origin.x + i * size.x, origin.y + j * size.y). Cells are stored
// as runs of consecutive i per row j, so memory stays proportional to the cells present
// (layers often cover only a small part of the model's bounding box).
//
// Sampling interpolates on exactly the same triangles that layerBuild.js draws in 3D, so
// virtual boreholes and cross-sections agree with what the user sees.

export class SparseGrid {
  /** @param {ReturnType<typeof import('./layerBuild.js').buildLayer>['grid']} spec */
  constructor(spec) {
    Object.assign(this, spec);
  }

  /** Index of node (i, j) into top/base, or -1 when absent. */
  index(i, j) {
    const r = j - this.j0;
    if (r < 0 || r >= this.h) return -1;
    const { rowStart, runI0, runLen, runOff } = this;
    for (let q = rowStart[r], end = rowStart[r + 1]; q < end; q++) {
      const s = runI0[q];
      if (i < s) return -1;
      if (i < s + runLen[q]) return runOff[q] + (i - s);
    }
    return -1;
  }

  /** Node coordinates of (i, j). */
  nodeXY(i, j) {
    return [this.ox + i * this.dx, this.oy + j * this.dy];
  }

  /**
   * Top and base elevation at map position (x, y), interpolated on the drawn triangulation.
   * @returns {{top:number, base:number} | null} null when the layer is absent there.
   */
  sample(x, y) {
    const fi = (x - this.ox) / this.dx;
    const fj = (y - this.oy) / this.dy;
    let i = Math.floor(fi);
    let j = Math.floor(fj);
    let tx = fi - i;
    let ty = fj - j;
    // Points exactly on the last row/column belong to the cell below/left.
    const EPS = 1e-9;
    if (tx < EPS && this.index(i, j) >= 0 && this.index(i + 1, j) < 0) { i -= 1; tx = 1; }
    if (ty < EPS && this.index(i, j) >= 0 && this.index(i, j + 1) < 0) { j -= 1; ty = 1; }

    const a = this.index(i, j);
    const b = this.index(i + 1, j);
    const c = this.index(i, j + 1);
    const d = this.index(i + 1, j + 1);
    const T = this.top;
    const B = this.base;
    const lerp3 = (p, wp, q, wq, r, wr) => ({
      top: T[p] * wp + T[q] * wq + T[r] * wr,
      base: B[p] * wp + B[q] * wq + B[r] * wr,
    });

    if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
      // Triangles (a,b,d) and (a,d,c), split along the a-d diagonal.
      if (tx >= ty) return lerp3(a, 1 - tx, b, tx - ty, d, ty);
      return lerp3(a, 1 - ty, d, tx, c, ty - tx);
    }
    if (a >= 0 && b >= 0 && c >= 0 && d < 0) {
      if (tx + ty <= 1 + EPS) return lerp3(a, 1 - tx - ty, b, tx, c, ty);
      return null;
    }
    if (a < 0 && b >= 0 && c >= 0 && d >= 0) {
      if (tx + ty >= 1 - EPS) return lerp3(d, tx + ty - 1, c, 1 - tx, b, 1 - ty);
      return null;
    }
    if (a >= 0 && b < 0 && c >= 0 && d >= 0) {
      if (ty >= tx - EPS) return lerp3(a, 1 - ty, d, tx, c, ty - tx);
      return null;
    }
    if (a >= 0 && b >= 0 && c < 0 && d >= 0) {
      if (tx >= ty - EPS) return lerp3(a, 1 - tx, b, tx - ty, d, ty);
      return null;
    }
    // Isolated node or edge: only exact hits count.
    if (a >= 0 && tx < EPS && ty < EPS) return { top: T[a], base: B[a] };
    return null;
  }

  /** Map-space bounding box of the nodes. */
  extent() {
    return {
      xmin: this.ox + this.iMin * this.dx,
      xmax: this.ox + this.iMax * this.dx,
      ymin: this.oy + this.j0 * this.dy,
      ymax: this.oy + (this.j0 + this.h - 1) * this.dy,
    };
  }
}
