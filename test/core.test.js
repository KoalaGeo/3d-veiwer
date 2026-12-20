import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLayer, parseG3dText } from '../src/viewer/layerBuild.js';
import { SparseGrid } from '../src/viewer/grid.js';
import { computeBorehole, computeSection, runsOf, samplePolyline, boreholeCsv } from '../src/viewer/analysis.js';
import { resolveRef, pickLang, normaliseCrs } from '../src/data/urls.js';

// A 3x3 block of nodes with a planar top (z = 10 + 0.1x) and flat base, spacing 10 m.
function planarLayer({ missing = [] } = {}) {
  const flat = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    if (missing.some(([a, b]) => a === i && b === j)) continue;
    const x = 1000 + i * 10;
    flat.push(i, j, 10 + 0.1 * (x - 1000), -5);
  }
  return buildLayer(flat, [1000, 2000], [10, 10], [1010, 2010]);
}

test('resolveRef resolves relative assets inside a MinIO prefix', () => {
  const base = 'https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/project.json';
  assert.equal(resolveRef('assets/mgr.g3d', base), 'https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/assets/mgr.g3d');
  assert.equal(resolveRef('https://a.b/c.g3d', base), 'https://a.b/c.g3d');
  assert.equal(resolveRef('assets/a.g3d', 'https://x.org/bgs/grangemouth/project.json'), 'https://x.org/bgs/grangemouth/assets/a.g3d');
  assert.equal(resolveRef('067_Knowsley/project.json', 'http://localhost:5173/data/bgs/projectsList.json'), 'http://localhost:5173/data/bgs/067_Knowsley/project.json');
});

test('pickLang and normaliseCrs', () => {
  assert.equal(pickLang({ en: 'Alluvium', pl: 'Aluwium' }), 'Alluvium');
  assert.equal(pickLang({ pl: 'Aluwium' }), 'Aluwium');
  assert.equal(pickLang('x'), 'x');
  assert.equal(normaliseCrs('27700'), 'EPSG:27700');
  assert.equal(normaliseCrs('EPSG:27700'), 'EPSG:27700');
});

test('parseG3dText rejects NUL-filled files with a clear message', () => {
  assert.throws(() => parseG3dText('\u0000'.repeat(100)), /NUL/);
  assert.deepEqual(parseG3dText('[1, 2, 3.5, 1.5]'), [1, 2, 3.5, 1.5]);
});

test('sparse grid indexes and samples exactly at nodes and by interpolation', () => {
  const { grid } = planarLayer();
  const g = new SparseGrid(grid);
  assert.equal(g.count, 9);
  assert.equal(g.index(0, 0), 0);
  assert.equal(g.index(2, 2), 8);
  assert.equal(g.index(3, 0), -1);
  const s = g.sample(1015, 2005);
  assert.ok(Math.abs(s.top - 11.5) < 1e-5, `top ${s.top}`);
  assert.ok(Math.abs(s.base + 5) < 1e-5);
  // on the far edge node
  assert.ok(Math.abs(g.sample(1020, 2020).top - 12) < 1e-5);
  assert.equal(g.sample(990, 2005), null);
  assert.equal(g.sample(1021, 2005), null);
});

test('sampling respects the triangulation where a corner node is missing', () => {
  const { grid } = planarLayer({ missing: [[1, 1]] });
  const g = new SparseGrid(grid);
  // block (0,0) has a,b,c but not d=(1,1): only the lower-left half triangle exists
  assert.ok(g.sample(1002, 2002));
  assert.equal(g.sample(1008, 2008), null);
});

test('mesh is closed: top + base + walls, outward normals on walls', () => {
  const { mesh } = planarLayer();
  // 3x3 nodes -> 4 blocks -> 8 top triangles, 8 base triangles, 8 boundary edges -> 16 wall triangles
  assert.equal(mesh.triangles, 8 + 8 + 16);
  assert.equal(mesh.boundaryEdges, 8);
  // every edge of a closed mesh is shared by exactly 2 triangles (by position)
  const key = (v) => [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]].map((n) => n.toFixed(3)).join(',');
  const edges = new Map();
  for (let t = 0; t < mesh.index.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = key(mesh.index[t + e]), b = key(mesh.index[t + ((e + 1) % 3)]);
      const k = a < b ? a + '|' + b : b + '|' + a;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  for (const [k, c] of edges) assert.equal(c, 2, `edge ${k} used ${c} times`);
});

test('virtual borehole stacks layers top-down with depths', () => {
  const mk = (top, base) => {
    const flat = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) flat.push(i, j, top, base);
    return new SparseGrid(buildLayer(flat, [0, 0], [10, 10], [5, 5]).grid);
  };
  const layers = [
    { id: 2, label: 'Till', color: '#0ff', weight: 2, grid: mk(8, 2) },
    { id: 1, label: 'Alluvium', color: '#ff0', weight: 1, grid: mk(10, 8) },
    { id: 3, label: 'Chalk', color: '#fff', weight: 3, grid: mk(2, -50) },
  ];
  const bh = computeBorehole(layers, 5, 5);
  assert.equal(bh.groundLevel, 10);
  assert.deepEqual(bh.intervals.map((r) => r.label), ['Alluvium', 'Till', 'Chalk']);
  assert.deepEqual(bh.intervals.map((r) => r.thickness), [2, 6, 52]);
  assert.equal(bh.intervals[2].depthBase, 60);
  assert.match(boreholeCsv(bh), /Chalk,2,-50,52,8,60/);
  assert.equal(computeBorehole(layers, 50, 50).intervals.length, 0);
});

test('section samples a polyline and finds layer runs', () => {
  const line = samplePolyline([[0, 0], [10, 0], [10, 10]], 2.5);
  assert.equal(line.length, 20);
  assert.equal(line.d[line.d.length - 1], 20);
  assert.deepEqual(line.vertexAt, [0, 10, 20]);
  assert.deepEqual(runsOf(Float32Array.from([NaN, 1, 2, NaN, 3])), [[1, 2], [4, 4]]);

  const { grid } = planarLayer();
  const sec = computeSection([{ id: 1, label: 'A', color: '#f00', weight: 0, grid: new SparseGrid(grid) }], [[995, 2010], [1025, 2010]]);
  assert.equal(sec.layers.length, 1);
  const runs = sec.layers[0].runs;
  assert.equal(runs.length, 1);
  // present only between x = 1000 and 1020
  const [s, e] = runs[0];
  assert.ok(sec.x[s] >= 1000 - 1e-9 && sec.x[e] <= 1020 + 1e-9);
  assert.ok(sec.zMax <= 12 + 1e-5 && sec.zMin === -5);
});
