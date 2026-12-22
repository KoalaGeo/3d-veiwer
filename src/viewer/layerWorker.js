// Web Worker: download one Geo3D layer, parse it and build its grid off the main thread.
// The smooth mesh is built only when asked for: with the load ({smooth: true}) while the smooth
// view is shown, or later from an already loaded grid ({type: 'mesh'}).
import { buildGrid, meshFromGrid, parseG3dText } from './layerBuild.js';

const meshTransfer = (mesh) => [mesh.positions.buffer, mesh.normals.buffer, mesh.index.buffer];

self.onmessage = async ({ data }) => {
  const { jobId } = data;
  try {
    if (data.type === 'mesh') {
      const mesh = meshFromGrid(data.grid, data.centre);
      self.postMessage({ jobId, ok: true, mesh }, meshTransfer(mesh));
      return;
    }
    const { url, origin, size, centre, smooth } = data;
    let res;
    try {
      res = await fetch(url);
    } catch {
      throw Object.assign(new Error('blocked by the browser (CORS) or network error'), { blocked: true });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const flat = parseG3dText(text);
    const grid = buildGrid(flat, origin, size);
    const mesh = smooth ? meshFromGrid(grid, centre) : null;
    const transfer = [grid.rowStart.buffer, grid.runI0.buffer, grid.runLen.buffer, grid.runOff.buffer, grid.top.buffer, grid.base.buffer];
    self.postMessage({ jobId, ok: true, grid, mesh, bytes: text.length }, mesh ? [...transfer, ...meshTransfer(mesh)] : transfer);
  } catch (err) {
    self.postMessage({ jobId, ok: false, error: err.message, blocked: !!err.blocked });
  }
};
