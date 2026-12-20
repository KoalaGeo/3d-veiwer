// Web Worker: download one Geo3D layer, parse it and build its grid + mesh off the main thread.
import { buildLayer, parseG3dText } from './layerBuild.js';

self.onmessage = async ({ data }) => {
  const { jobId, url, origin, size, centre } = data;
  try {
    let res;
    try {
      res = await fetch(url);
    } catch {
      throw Object.assign(new Error('blocked by the browser (CORS) or network error'), { blocked: true });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const flat = parseG3dText(text);
    const { grid, mesh } = buildLayer(flat, origin, size, centre);
    const transfer = [
      grid.rowStart.buffer, grid.runI0.buffer, grid.runLen.buffer, grid.runOff.buffer, grid.top.buffer, grid.base.buffer,
      mesh.positions.buffer, mesh.normals.buffer, mesh.index.buffer,
    ];
    self.postMessage({ jobId, ok: true, grid, mesh, bytes: text.length }, transfer);
  } catch (err) {
    self.postMessage({ jobId, ok: false, error: err.message, blocked: !!err.blocked });
  }
};
