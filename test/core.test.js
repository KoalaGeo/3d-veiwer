import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLayer, buildGrid, meshFromGrid, cellIndices, parseG3dText } from '../src/viewer/layerBuild.js';
import { SparseGrid } from '../src/viewer/grid.js';
import { computeBorehole, computeSection, runsOf, samplePolyline, sampleCellSteps, boreholeCsv } from '../src/viewer/analysis.js';
import { pickRay } from '../src/viewer/picking.js';
import { resolveRef, pickLang, normaliseCrs } from '../src/data/urls.js';

// A 3x3 block of 10 m cells with a planar top (z = 10 + 0.1x at the cell centre) and flat base.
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

test('sparse grid returns the cell under a point, over the whole cell footprint', () => {
  const { grid } = planarLayer();
  const g = new SparseGrid(grid);
  assert.equal(g.count, 9);
  assert.equal(g.index(0, 0), 0);
  assert.equal(g.index(2, 2), 8);
  assert.equal(g.index(3, 0), -1);
  // cell (1, 0) is centred at (1010, 2000) and spans 1005-1015 x 1995-2005: one value throughout
  for (const [x, y] of [[1010, 2000], [1005, 1995], [1014.99, 2004.99]]) {
    assert.deepEqual(g.sample(x, y), { top: 11, base: -5 }, `at ${x},${y}`);
  }
  assert.equal(g.sample(1015, 2000).top, 12, 'a shared edge belongs to the cell to the east');
  // outer edges: the footprint reaches half a cell beyond the outermost centres
  assert.equal(g.sample(995, 2000).top, 10);
  assert.equal(g.sample(994.99, 2000), null);
  assert.equal(g.sample(1024.99, 2024.99).top, 12);
  assert.equal(g.sample(1025, 2000), null);
  assert.deepEqual(g.extent(), { xmin: 995, xmax: 1025, ymin: 1995, ymax: 2025 });
  // a missing cell leaves exactly its own footprint empty
  const h = new SparseGrid(planarLayer({ missing: [[1, 1]] }).grid);
  assert.equal(h.sample(1010, 2010), null);
  assert.equal(h.sample(1005.01, 2014.99), null);
  assert.equal(h.sample(1004.99, 2010).top, 10);
});

test('smooth sampling interpolates on the triangles through the cell centres', () => {
  const g = new SparseGrid(planarLayer().grid);
  const s = g.sampleSmooth(1015, 2005);
  assert.ok(Math.abs(s.top - 11.5) < 1e-5, `top ${s.top}`);
  assert.ok(Math.abs(s.base + 5) < 1e-5);
  assert.ok(Math.abs(g.sampleSmooth(1020, 2020).top - 12) < 1e-5);
  assert.equal(g.sampleSmooth(990, 2005), null);
  assert.equal(g.sampleSmooth(1021, 2005), null);
  // with centre (1,1) missing, block (0,0) keeps only its lower-left triangle
  const h = new SparseGrid(planarLayer({ missing: [[1, 1]] }).grid);
  assert.ok(h.sampleSmooth(1002, 2002));
  assert.equal(h.sampleSmooth(1008, 2008), null);
});

test('cell indices for the instanced columns follow storage order', () => {
  const grid = buildGrid([5, 7, 1, 0, 3, 7, 1, 0, 4, 8, 1, 0], [0, 0], [10, 10]);
  // sorted row-major: (3,7), (5,7), (4,8) -> relative to iMin = 3, j0 = 7
  assert.deepEqual(Array.from(cellIndices(grid)), [0, 0, 2, 0, 1, 1]);
  assert.ok(cellIndices(grid) instanceof Uint16Array);
});

test('smooth mesh is closed: top + base + walls, outward normals on walls', () => {
  const { mesh, grid } = planarLayer();
  const again = meshFromGrid(grid, [1010, 2010]);
  assert.deepEqual(Array.from(again.index), Array.from(mesh.index), 'built later from the grid = built with the load');
  assert.deepEqual(Array.from(again.positions), Array.from(mesh.positions));
  assert.equal(buildLayer([0, 0, 1, 0], [0, 0], [10, 10], [0, 0], { mesh: false }).mesh, null);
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

  const layer = { id: 1, label: 'A', color: '#f00', weight: 0, grid: new SparseGrid(planarLayer().grid) };
  // From 990 to 1030 along the middle row: outside, three 10 m cells, outside.
  const sec = computeSection([layer], [[990, 2010], [1030, 2010]]);
  assert.deepEqual(Array.from(sec.d), [0, 5, 5, 15, 15, 25, 25, 35, 35, 40], 'cut at every cell edge');
  assert.deepEqual(Array.from(sec.layers[0].top), [NaN, NaN, 10, 10, 11, 11, 12, 12, NaN, NaN], 'one flat step per cell');
  assert.deepEqual(sec.layers[0].runs, [[2, 7]]);
  assert.equal(sec.zMax, 12);
  assert.equal(sec.zMin, -5);
  // a diagonal through cell corners is not cut twice at the same point
  const diag = sampleCellSteps([[996, 1996], [1024, 2024]], [{ ox: 1000, oy: 2000, dx: 10, dy: 10 }]);
  assert.equal(diag.d.length, 6);
  // too many pieces: regular sampling instead
  assert.equal(sampleCellSteps([[0, 0], [1e6, 0]], [{ ox: 0, oy: 0, dx: 1, dy: 1 }], 100), null);
  const regular = computeSection([layer], [[990, 2010], [1030, 2010]], { step: 2 });
  assert.equal(regular.d.length, 21);
});

test('picking finds a cell anywhere on its footprint, out to its outer edge', () => {
  const layer = { id: 1, grid: new SparseGrid(planarLayer().grid) };
  const box = { xmin: 990, xmax: 1030, ymin: 1990, ymax: 2030, zmin: -10, zmax: 20 };
  // Straight down at x = 1024 (inside the east column, 1 m from its outer edge). World frame:
  // X = x - cx, Y = z * ve, Z = -(y - cy), with the local origin at (1010, 2010).
  const ray = (x, y) => ({ origin: { x: x - 1010, y: 100, z: -(y - 2010) }, direction: { x: 0, y: -1, z: 0 } });
  const opts = { layers: [layer], ve: 1, centre: [1010, 2010], box, step: 5 };
  const hit = pickRay(ray(1024, 2024), opts);
  assert.ok(hit && Math.abs(hit.z - 12) < 0.05, `hit ${JSON.stringify(hit)}`);
  assert.equal(pickRay(ray(1026, 2024), opts), null);
  assert.equal(pickRay(ray(1024, 2024), { ...opts, smooth: true }), null, 'the smooth surface stops at the cell centres');
});

test('vocab: codes from file names and PID .html links', async () => {
  const { codesFromFile, lexiconLinksFor, searchTermFor, pidPage, namesAgree } = await import('../src/data/vocab.js');
  assert.deepEqual(codesFromFile('ALV-XSZC.g3d'), { lex: 'ALV', alt: null, rcs: 'XSZC' });
  assert.deepEqual(codesFromFile('w_ssg.g3d'), { lex: 'SSG', alt: null, rcs: null });
  assert.deepEqual(codesFromFile('TILL_A.g3d.json'), { lex: 'TILL', alt: null, rcs: null });
  assert.deepEqual(codesFromFile('peat3.g3d'), { lex: 'PEAT3', alt: 'PEAT', rcs: null });
  assert.deepEqual(codesFromFile('RBD1-V.g3d'), { lex: 'RBD1', alt: 'RBD', rcs: 'V' });
  assert.deepEqual(codesFromFile('base model.g3d'), { lex: null, alt: null, rcs: null });
  const links = lexiconLinksFor({ sourceId: 'bgs', file: 'ALV-XSZC.g3d' });
  assert.equal(links[0].href, 'https://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/ALV.html');
  assert.equal(links[0].pid, 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/ALV');
  assert.equal(links[1].href, 'https://data.bgs.ac.uk/id/EarthMaterialClass/RockClassAll/XSZC.html');
  assert.deepEqual(lexiconLinksFor({ sourceId: 'other', file: 'ALV.g3d' }), []);
  assert.equal(pidPage('http://data.bgs.ac.uk/id/Geochronology/Division/X'), 'https://data.bgs.ac.uk/id/Geochronology/Division/X.html');
  assert.equal(pidPage('https://example.org/x'), 'https://example.org/x');
  assert.equal(pidPage('javascript:alert(1)'), null);
  assert.equal(searchTermFor('Made Ground (in Hull area)'), 'made ground');
  assert.equal(namesAgree('Shirdley Hill Sand', 'Shirdley Hill Sand Formation'), true);
  assert.equal(namesAgree('Mid sand', 'Some Other Sand Member'), false, 'generic words do not count');
  assert.equal(namesAgree('Unit 4', 'Anything'), true, 'nothing distinctive to compare');
  assert.equal(namesAgree('ALV deposits', 'River Terrace', 'ALV'), true, 'label names the code');
  assert.equal(searchTermFor('Tidal Flat Deposits - Clay'), 'tidal flat deposits');
  assert.equal(searchTermFor('Peat "x"'), 'peat x');
});

test('vocab client parses JSON-LD, resolves linked labels and treats empty answers as not found', async () => {
  const { createVocabClient } = await import('../src/data/vocab.js');
  const S = 'http://www.w3.org/2004/02/skos/core#';
  const L = 'http://data.bgs.ac.uk/ref/Lexicon/';
  // Synthetic vocabulary (not BGS content).
  const docs = {
    'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/TST': [{
      '@id': 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/TST',
      [S + 'prefLabel']: [{ '@language': 'en', '@value': 'Test Formation' }],
      [S + 'notation']: [{ '@language': 'en', '@value': 'TST' }],
      [S + 'definition']: [{ '@language': 'en', '@value': 'A unit used in tests.' }],
      [S + 'broader']: [{ '@id': 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/PAR' }],
      [L + 'hasRockUnitRank']: [{ '@id': 'http://data.bgs.ac.uk/id/Lexicon/RockUnitRank/F' }],
    }],
    'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/PAR': [{ '@id': 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/PAR', [S + 'prefLabel']: [{ '@value': 'Parent Group' }] }],
    'http://data.bgs.ac.uk/id/Lexicon/RockUnitRank/F': [{ '@id': 'http://data.bgs.ac.uk/id/Lexicon/RockUnitRank/F', [S + 'prefLabel']: [{ '@language': 'en', '@value': 'Formation' }] }],
  };
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.startsWith('https://data.bgs.ac.uk/sparql')) {
      assert.match(decodeURIComponent(url), /CONTAINS\(LCASE\(STR\(\?l\)\), "test"\)/);
      return { ok: true, json: async () => ({ results: { bindings: [{ c: { value: 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/TST' }, label: { value: 'Test Formation' }, deprecated: { value: '0' } }] } }) };
    }
    const uri = decodeURIComponent(url.split('uri=')[1]);
    return { ok: true, json: async () => docs[uri] ?? [] };
  };
  const v = createVocabClient(fakeFetch);
  const r = await v.lexicon('TST');
  assert.equal(r.found, true);
  assert.equal(r.label, 'Test Formation');
  assert.equal(r.definition, 'A unit used in tests.');
  assert.equal(r.rank.label, 'Formation');
  assert.equal(r.parent.label, 'Parent Group');
  assert.equal(r.age, null);
  assert.equal(r.href, 'https://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/TST.html');
  const n = calls.length;
  await v.lexicon('TST');
  assert.equal(calls.length, n, 'second lookup is served from cache');
  assert.equal((await v.lexicon('TST2', 'TST')).viaAlt, true);
  assert.deepEqual(await v.lexicon('NOPE'), { found: false, code: 'NOPE', tried: ['NOPE'], pid: 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/NOPE', href: 'https://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/NOPE.html' });
  const sug = await v.suggest('Test (lower)');
  assert.equal(sug.term, 'test');
  assert.equal(sug.items[0].code, 'TST');
});

test('vocab suggestions fall back to the longest distinctive word when only deprecated or no entries match', async () => {
  const { createVocabClient } = await import('../src/data/vocab.js');
  const asked = [];
  const v = createVocabClient(async (url) => {
    const term = /CONTAINS\(LCASE\(STR\(\?l\)\), "([^"]*)"\)/.exec(decodeURIComponent(url))[1];
    asked.push(term);
    const row = (code, label, dep) => ({ c: { value: `http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/${code}` }, label: { value: label }, deprecated: { value: dep } });
    const rows = term === 'testite' ? [row('TT', 'Testite Beds', '0')] : term === 'testite group' ? [row('OLD', 'Old Testite Group', '1')] : [];
    return { ok: true, json: async () => ({ results: { bindings: rows } }) };
  });
  const r = await v.suggest('Testite Group');
  assert.deepEqual(asked, ['testite group', 'testite']);
  assert.equal(r.term, 'testite');
  assert.equal(r.items[0].href, 'https://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/TT.html');
  assert.equal(r.items[0].code, 'TT', 'code comes from the PID');
  assert.equal(r.items[0].deprecated, false);
  const none = await createVocabClient(async () => ({ ok: true, json: async () => ({ results: { bindings: [] } }) })).suggest('Mid sand');
  assert.deepEqual(none, { term: 'mid sand', items: [] }, 'short and generic words are not searched alone');
});

test('runtime config: same-origin proxy prefix for live hosts only, relative to the page', async () => {
  globalThis.location = new URL('https://viewer.example/sub/');
  globalThis.document = { baseURI: 'https://viewer.example/sub/index.html' };
  try {
    const { fetchUrl, setRuntimeConfig, loadRuntimeConfig } = await import('../src/data/catalogue.js');
    const live = 'https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley%2Fproject.json';
    assert.equal(fetchUrl(live), live, 'no proxy by default (GitHub Pages)');
    setRuntimeConfig({ liveProxy: '__live/' });
    assert.equal(fetchUrl(live), 'https://viewer.example/sub/__live/osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley%2Fproject.json');
    assert.equal(fetchUrl('https://data.bgs.ac.uk/id/x'), 'https://data.bgs.ac.uk/id/x', 'other hosts are fetched directly');
    for (const bad of ['//evil.example/', 'https://evil.example/', 'javascript:x/', '__live', 42]) {
      setRuntimeConfig({ liveProxy: bad });
      assert.equal(fetchUrl(live), live, `rejects ${bad}`);
    }
    const cfg = await loadRuntimeConfig(async () => ({ ok: true, json: async () => ({ liveProxy: '__live/' }) }));
    assert.equal(cfg.liveProxy, '__live/');
    const missing = await loadRuntimeConfig(async () => { throw new TypeError('offline'); });
    assert.equal(missing.liveProxy, '__live/', 'a failed fetch keeps the current settings');
    setRuntimeConfig({});
  } finally {
    delete globalThis.location;
    delete globalThis.document;
  }
});
