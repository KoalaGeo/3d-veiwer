// The model viewer page: 3D scene, layer tree, virtual borehole and cross-section tools.
import DOMPurify from 'dompurify';
import { ModelScene } from './scene.js';
import { SparseGrid } from './grid.js';
import { pickRay } from './picking.js';
import { computeBorehole, computeSection, boreholeCsv, sectionCsv } from './analysis.js';
import { el, renderSectionSvg, renderBoreholeSvg, download, svgToString, fmtDist } from './panels.js';
import { fetchUrl, explainAccessError, DataAccessError } from '../data/catalogue.js';
import { vocabCard } from './vocabCard.js';

const fmtE = (v) => Math.round(v).toLocaleString('en-GB');
const SURFACE_KEY = 'geo3d.surface'; // remembered choice: 'cells' (default) or 'smooth'
const savedSurface = () => { try { return localStorage.getItem(SURFACE_KEY) === 'smooth' ? 'smooth' : 'cells'; } catch { return 'cells'; } };
const fmtZ = (v) => `${v.toFixed(2)} m`;

/**
 * @param {HTMLElement} host
 * @param {ReturnType<import('../data/catalogue.js').normaliseProject>} model
 */
export function mountViewer(host, model) {
  const layers = model.layers.map((l) => ({
    ...l,
    status: 'pending',
    error: null,
    visible: l.autoload && (model.groups.find((g) => g.id === l.groupId)?.autoload ?? true),
    opacity: 1,
    grid: null,
  }));
  const byId = new Map(layers.map((l) => [l.id, l]));
  const minCell = Math.min(...layers.filter((l) => l.voxel).map((l) => Math.min(...l.voxel.size)), 50);

  const state = {
    tool: 'inspect',
    ve: model.scaleZ.default,
    boreholes: [],
    bhCounter: 0,
    section: null,
    draft: [],
    slice: null,
    drawer: null, // 'section' | 'boreholes' | null
    sectionVe: 'auto',
    fence: true,
    cut: false,
    cutFlip: false,
    surface: savedSurface(),
  };

  // ---------------------------------------------------------------- layout
  const toolBtn = (id, label, key, icon) =>
    el('button', { class: 'tool', 'data-tool': id, title: `${label} (${key})`, onclick: () => setTool(id) }, el('span', { class: 'icon', 'aria-hidden': 'true', text: icon }), label);
  const veInput = el('input', { type: 'range', min: model.scaleZ.min, max: model.scaleZ.max, step: model.scaleZ.step, value: state.ve, 'aria-label': 'Vertical exaggeration' });
  const veLabel = el('output', { class: 've-value', text: `×${state.ve}` });
  const surfaceBtn = (mode, label, title) =>
    el('button', { 'data-surface': mode, 'aria-pressed': String(state.surface === mode), title, onclick: () => setSurface(mode), text: label });

  const topbar = el('header', { class: 'topbar' },
    el('a', { href: '#/', class: 'back', title: 'All models' }, '←', el('span', { class: 'hide-sm', text: ' Models' })),
    el('h1', { class: 'model-title', title: model.title, text: model.title }),
    el('div', { class: 'toolgroup', role: 'toolbar', 'aria-label': 'Tools' },
      toolBtn('inspect', 'Inspect', 'I', '⌖'),
      toolBtn('borehole', 'Virtual borehole', 'B', '⊥'),
      toolBtn('section', 'Cross-section', 'S', '⟋'),
    ),
    el('label', { class: 've', title: 'Vertical exaggeration' }, el('span', { class: 'hide-sm', text: 'Vertical ×' }), veInput, veLabel),
    el('div', { class: 'seg', role: 'group', 'aria-label': 'Surface style' },
      surfaceBtn('cells', 'Cells', 'Draw every grid cell as a column, as in the model data (C)'),
      surfaceBtn('smooth', 'Smooth', 'Join the cell centres into smooth surfaces; small patches may not show (C)'),
    ),
    el('div', { class: 'toolgroup' },
      el('button', { class: 'icon-btn', title: 'View from above', onclick: () => scene.topView(), text: '⊙' }),
      el('button', { class: 'icon-btn', title: 'Reset view (R)', onclick: () => scene.resetView(), text: '⟲' }),
      el('button', { class: 'icon-btn', title: 'Save screenshot', onclick: () => download(`${slug(model.title)}.png`, dataUrlToBlob(scene.screenshot())), text: '⧉' }),
      el('button', { class: 'icon-btn', title: 'Help', onclick: () => toggleHelp(true), text: '?' }),
    ),
  );

  const tabs = ['Layers', 'Slice', 'About'];
  const tabNav = el('nav', { class: 'tabs', role: 'tablist' }, tabs.map((t) => el('button', { role: 'tab', 'data-tab': t, onclick: () => showTab(t), text: t })));
  const layersPanel = el('div', { class: 'tab-panel', 'data-panel': 'Layers' });
  const slicePanel = el('div', { class: 'tab-panel', 'data-panel': 'Slice' });
  const aboutPanel = el('div', { class: 'tab-panel', 'data-panel': 'About' });
  const sidebar = el('aside', { class: 'sidebar' }, tabNav, layersPanel, slicePanel, aboutPanel);

  const canvasHost = el('div', { class: 'canvas-host' });
  const hint = el('div', { class: 'hint', role: 'status' });
  const progress = el('div', { class: 'progress' }, el('div', { class: 'bar' }), el('span', { class: 'label' }));
  const compass = el('div', { class: 'compass', title: 'North arrow' },
    el('svg', { viewBox: '-20 -20 40 40', width: 46, height: 46, 'aria-hidden': 'true' },
      el('path', { d: 'M0,-15 L5,0 L-5,0 Z', fill: '#b3261e' }),
      el('path', { d: 'M0,15 L5,0 L-5,0 Z', fill: '#c5cdd6' }),
      el('text', { x: 0, y: -4, 'text-anchor': 'middle', 'font-size': 7, 'font-weight': 700, fill: '#fff', text: 'N' }),
    ));
  const status = el('div', { class: 'statusbar', text: model.crs });
  const popup = el('div', { class: 'popup', hidden: true });
  const tooltip = el('div', { class: 'tooltip', hidden: true });
  const banner = el('div', { class: 'banner', hidden: true });
  const stage = el('main', { class: 'stage' }, canvasHost, hint, progress, compass, status, popup, tooltip, banner);

  const drawerTabs = el('nav', { class: 'drawer-tabs' },
    el('button', { 'data-drawer': 'section', onclick: () => openDrawer(state.drawer === 'section' ? null : 'section') }, 'Cross-section'),
    el('button', { 'data-drawer': 'boreholes', onclick: () => openDrawer(state.drawer === 'boreholes' ? null : 'boreholes') }, 'Boreholes ', el('span', { class: 'badge', text: '0' })),
    el('button', { class: 'drawer-close', title: 'Close panel', onclick: () => openDrawer(null), text: '▾' }),
  );
  const sectionBody = el('div', { class: 'drawer-body', 'data-body': 'section' });
  const boreholeBody = el('div', { class: 'drawer-body', 'data-body': 'boreholes' });
  const drawer = el('section', { class: 'drawer' }, drawerTabs, sectionBody, boreholeBody);
  const main = el('div', { class: 'main-col' }, stage, drawer);

  const helpDlg = el('div', { class: 'help', hidden: true, onclick: (e) => { if (e.target === helpDlg) toggleHelp(false); } },
    el('div', { class: 'help-card' },
      el('h2', { text: 'Using the viewer' }),
      el('ul', {},
        el('li', {}, el('b', { text: 'Rotate' }), ' left-drag · ', el('b', { text: 'Pan' }), ' right-drag (or Shift + drag) · ', el('b', { text: 'Zoom' }), ' wheel'),
        el('li', {}, el('b', { text: 'Inspect (I)' }), ': click a layer for its name and the depths at that point.'),
        el('li', {}, el('b', { text: 'Virtual borehole (B)' }), ': click the model to drill. The log lists each unit with top, base and thickness, and can be downloaded as CSV. You can also type an easting/northing.'),
        el('li', {}, el('b', { text: 'Cross-section (S)' }), ': click two or more points, then click the last point again, press Enter or choose Finish. Hover the section to locate it in 3D; click it to drill a borehole there.'),
        el('li', {}, el('b', { text: 'Slice' }), ': trim the model with an easting / northing / elevation box to see inside.'),
        el('li', {}, el('b', { text: 'Cells / Smooth (C)' }), ': Cells draws every grid cell as a column, exactly as in the model data. Smooth joins the cell centres into smooth surfaces, which looks softer but can hide patches only a cell or two wide.'),
        el('li', {}, 'Coordinates are ', el('b', { text: model.crs }), ' (British National Grid for BGS models); elevations in metres above Ordnance Datum.'),
      ),
      el('p', { class: 'muted', text: 'Boreholes, sections and the inspect popup report the model\'s own cell values, as drawn in the Cells view, whichever view is shown. A geological model is an interpretation; ground conditions may differ.' }),
      el('button', { class: 'primary', onclick: () => toggleHelp(false), text: 'Close' }),
    ),
  );

  const viewer = el('div', { class: 'viewer' }, topbar, el('div', { class: 'viewer-body' }, sidebar, main), helpDlg);
  setChildren(host, viewer);

  const scene = new ModelScene(canvasHost, model, state.ve);
  scene.surface = state.surface;
  scene.onRender = () => { compass.style.setProperty('--heading', `${-scene.headingDeg()}deg`); };

  veInput.addEventListener('input', () => {
    state.ve = Number(veInput.value);
    veLabel.textContent = `×${state.ve}`;
    scene.setExaggeration(state.ve);
  });

  // ---------------------------------------------------------------- layers
  function renderLayers() {
    const groups = model.groups.length ? model.groups : [{ id: null, label: 'Layers' }];
    const ungrouped = layers.filter((l) => !model.groups.some((g) => g.id === l.groupId));
    const sections = groups.map((g) => ({ g, items: layers.filter((l) => l.groupId === g.id) }));
    if (ungrouped.length && model.groups.length) sections.push({ g: { id: '_none', label: 'Other' }, items: ungrouped });
    if (!model.groups.length) sections[0].items = layers;

    const allVisible = layers.every((l) => l.visible);
    setChildren(layersPanel, 
      el('div', { class: 'layer-actions' },
        el('button', { class: 'link', onclick: () => setAll(true), disabled: allVisible, text: 'Show all' }),
        el('button', { class: 'link', onclick: () => setAll(false), text: 'Hide all' }),
      ),
      ...sections.filter((s) => s.items.length).map(({ g, items }) => {
        const on = items.filter((l) => l.visible).length;
        const cb = el('input', { type: 'checkbox', checked: on === items.length, 'aria-label': `Show ${g.label}` });
        cb.indeterminate = on > 0 && on < items.length;
        cb.addEventListener('change', () => { for (const l of items) setVisible(l, cb.checked, false); renderLayers(); });
        return el('details', { class: 'layer-group', open: true },
          el('summary', {}, cb, el('span', { class: 'group-label', text: g.label }), el('span', { class: 'count', text: `${items.length}` })),
          el('ul', { class: 'layer-list' }, items.map(layerRow)),
        );
      }),
    );
  }

  function layerRow(l) {
    const cb = el('input', { type: 'checkbox', checked: l.visible, 'aria-label': `Show ${l.label}`, disabled: l.status === 'error' || !l.supported });
    cb.addEventListener('change', () => { setVisible(l, cb.checked); });
    const opacity = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: l.opacity, 'aria-label': `Opacity of ${l.label}`, title: 'Opacity' });
    opacity.addEventListener('input', () => { l.opacity = Number(opacity.value); scene.setLayerOpacity(l.id, l.opacity); });
    const statusIcon = l.status === 'loading' || l.status === 'pending'
      ? el('span', { class: 'spinner', title: 'Loading…' })
      : l.status === 'error' ? el('span', { class: 'err', title: `Could not load: ${l.error}`, text: '⚠' }) : null;
    return el('li', { class: `layer ${l.status}`, 'data-id': l.id },
      el('label', { class: 'layer-main' }, cb, el('span', { class: 'swatch', style: `background:${l.color}` }), el('span', { class: 'layer-label', text: l.label, title: `${l.label}${l.file ? ` · ${l.file}` : ''}` }), statusIcon),
      el('div', { class: 'layer-tools' },
        opacity,
        el('button', { class: 'link', title: 'Show only this layer', onclick: () => solo(l), text: 'solo' }),
        el('button', { class: 'link', title: 'About this unit (BGS Lexicon)', onclick: (e) => showLayerInfo(l, e), text: 'info' }),
      ),
      l.status === 'error' ? el('div', { class: 'layer-error', text: l.error }) : null,
    );
  }

  function setVisible(l, visible, rerender = true) {
    l.visible = visible;
    scene.setLayerVisible(l.id, visible);
    if (visible && l.status === 'pending') queueLayer(l, true);
    if (rerender) renderLayers();
  }
  function setAll(v) { for (const l of layers) if (l.status !== 'error') setVisible(l, v, false); renderLayers(); }
  function solo(l) { for (const o of layers) setVisible(o, o === l, false); renderLayers(); }

  // ---------------------------------------------------------------- loading
  const poolSize = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const workers = Array.from({ length: poolSize }, () => new Worker(new URL('./layerWorker.js', import.meta.url), { type: 'module' }));
  const idle = [...workers];
  const queue = [];
  const jobs = new Map();
  let jobSeq = 0;
  let blockedShown = false;
  for (const w of workers) {
    w.onmessage = ({ data }) => {
      const job = jobs.get(data.jobId);
      jobs.delete(data.jobId);
      idle.push(w);
      if (job?.type === 'mesh') onMeshResult(job.layer, data);
      else if (job) onLayerResult(job.layer, data);
      pump();
    };
  }
  function queueLayer(l, urgent = false) {
    if (l.status !== 'pending' || !l.supported) return;
    l.status = 'loading';
    const job = { type: 'load', layer: l };
    if (urgent) queue.unshift(job); else queue.push(job);
    pump();
  }
  /** Build a layer's smooth mesh from its loaded grid (smooth view only). */
  function queueMesh(l) {
    if (!l?.grid || l.meshPending) return;
    l.meshPending = true;
    queue.push({ type: 'mesh', layer: l });
    pump();
  }
  function pump() {
    while (idle.length && queue.length) {
      const job = queue.shift();
      const l = job.layer;
      if (job.type === 'mesh' && !scene.needsSmooth(l.id)) { l.meshPending = false; continue; }
      const w = idle.pop();
      const jobId = ++jobSeq;
      jobs.set(jobId, job);
      if (job.type === 'mesh') w.postMessage({ jobId, type: 'mesh', grid: l.grid, centre: scene.centre });
      else w.postMessage({ jobId, type: 'load', url: fetchUrl(l.url), origin: l.voxel.origin, size: l.voxel.size, centre: scene.centre, smooth: state.surface === 'smooth' });
    }
    updateProgress();
  }
  function onMeshResult(l, data) {
    l.meshPending = false;
    if (data.ok) scene.setSmoothMesh(l.id, data.mesh);
    else console.warn(`Smooth surface for ${l.label} could not be built: ${data.error}`);
    updateProgress();
  }
  function setSurface(mode) {
    if (mode === state.surface) return;
    state.surface = mode;
    try { localStorage.setItem(SURFACE_KEY, mode); } catch { /* storage unavailable: not remembered */ }
    for (const b of topbar.querySelectorAll('[data-surface]')) b.setAttribute('aria-pressed', String(b.dataset.surface === mode));
    if (mode === 'cells') {
      for (let k = queue.length - 1; k >= 0; k--) if (queue[k].type === 'mesh') { queue[k].layer.meshPending = false; queue.splice(k, 1); }
    }
    for (const id of scene.setSurface(mode)) queueMesh(byId.get(id));
    updateProgress();
  }
  function onLayerResult(l, data) {
    if (data.ok) {
      l.grid = new SparseGrid(data.grid);
      l.status = 'ready';
      scene.addLayer(l.id, l.grid, l.color, l.visible, data.mesh);
      if (scene.needsSmooth(l.id)) queueMesh(l);
    } else {
      l.status = 'error';
      l.error = data.error;
      if (data.blocked && !blockedShown) {
        blockedShown = true;
        showBanner(explainAccessError(new DataAccessError('blocked', { url: l.url, kind: 'blocked' })));
      }
    }
    const row = layersPanel.querySelector(`li[data-id="${CSS.escape(String(l.id))}"]`);
    if (row) row.replaceWith(layerRow(l));
    updateProgress();
  }
  function updateProgress() {
    const total = layers.filter((l) => l.supported && l.status !== 'pending').length;
    const done = layers.filter((l) => l.status === 'ready' || l.status === 'error').length;
    const failed = layers.filter((l) => l.status === 'error').length;
    const smoothing = layers.filter((l) => l.meshPending).length;
    progress.querySelector('.bar').style.width = `${total ? (100 * done) / total : 0}%`;
    progress.querySelector('.label').textContent = done < total ? `Loading layers ${done}/${total}`
      : smoothing ? `Building smooth surfaces · ${smoothing} to go`
        : failed ? `${failed} layer${failed > 1 ? 's' : ''} could not be loaded` : '';
    progress.classList.toggle('done', done >= total && !smoothing);
    progress.classList.toggle('warn', done >= total && failed > 0);
  }
  for (const l of layers) {
    if (!l.supported) { l.status = 'error'; l.error = 'unsupported layer type'; }
    else if (l.visible) queueLayer(l);
  }

  // ---------------------------------------------------------------- picking
  const searchBox = () => {
    const b = model.bbox;
    const s = state.slice;
    return s ? { xmin: Math.max(b.xmin, s.xmin), xmax: Math.min(b.xmax, s.xmax), ymin: Math.max(b.ymin, s.ymin), ymax: Math.min(b.ymax, s.ymax), zmin: Math.max(b.zmin, s.zmin), zmax: Math.min(b.zmax, s.zmax) } : b;
  };
  function pickAt(clientX, clientY) {
    const pickable = layers.filter((l) => l.grid && l.visible && l.opacity >= 0.3);
    return pickRay(scene.rayFromClient(clientX, clientY), {
      layers: pickable, ve: state.ve, centre: scene.centre, box: searchBox(),
      keep: state.cut ? (x, y) => scene.keepsPoint(x, y) : null, step: minCell / 2,
      smooth: state.surface === 'smooth', // pick what is drawn; the tools still read the cells
    });
  }
  const loadedLayers = () => layers.filter((l) => l.grid);

  let moveScheduled = false;
  let lastMove = null;
  canvasHost.addEventListener('pointermove', (e) => {
    lastMove = e;
    if (moveScheduled) return;
    moveScheduled = true;
    setTimeout(() => {
      moveScheduled = false;
      if (!lastMove) return;
      const hit = pickAt(lastMove.clientX, lastMove.clientY);
      status.textContent = hit
        ? `E ${fmtE(hit.x)}  N ${fmtE(hit.y)}  Z ${hit.z.toFixed(1)} m OD  ·  ${hit.layer.label}`
        : model.crs;
    }, 60);
  });
  canvasHost.addEventListener('pointerleave', () => { lastMove = null; status.textContent = model.crs; });

  let down = null;
  canvasHost.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button }; });
  canvasHost.addEventListener('pointerup', (e) => {
    if (!down || e.button !== 0 || down.button !== 0) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 5) return; // that was a drag (orbit/pan)
    onCanvasClick(e);
  });

  function onCanvasClick(e) {
    const hit = pickAt(e.clientX, e.clientY);
    if (state.tool === 'inspect') {
      if (hit) showPopup(hit, e); else hidePopup();
    } else if (state.tool === 'borehole') {
      if (hit) drill(hit.x, hit.y);
      else toast('Click on the model to drill a borehole.');
    } else if (state.tool === 'section') {
      if (!hit) { toast('Click on the model to place section points.'); return; }
      const last = state.draft[state.draft.length - 1];
      if (last && Math.hypot(hit.x - last[0], hit.y - last[1]) < Math.max(scene.span / 150, minCell) && state.draft.length >= 2) {
        finishSection();
        return;
      }
      state.draft.push([hit.x, hit.y]);
      scene.setDraftPoints(state.draft);
      updateHint();
    }
  }

  function showPopup(hit, e) {
    const s = hit.layer.grid.sample(hit.x, hit.y);
    setChildren(popup,
      el('button', { class: 'close', 'aria-label': 'Close', onclick: hidePopup, text: '×' }),
      el('div', { class: 'popup-title' }, el('span', { class: 'swatch', style: `background:${hit.layer.color}` }), el('b', { text: hit.layer.label })),
      hit.layer.group ? el('div', { class: 'muted', text: hit.layer.group }) : null,
      el('table', { class: 'kv' },
        row('Easting', fmtE(hit.x)), row('Northing', fmtE(hit.y)),
        s ? row('Top', `${s.top.toFixed(2)} m OD`) : null,
        s ? row('Base', `${s.base.toFixed(2)} m OD`) : null,
        s ? row('Thickness', fmtZ(s.top - s.base)) : null,
      ),
      vocabCard(hit.layer, { onChange: placePopup }),
      el('div', { class: 'popup-actions' },
        el('button', { onclick: () => { drill(hit.x, hit.y); hidePopup(); }, text: 'Drill borehole here' }),
        el('button', { onclick: () => { setVisible(hit.layer, false); hidePopup(); }, text: 'Hide layer' }),
      ),
    );
    const r = stage.getBoundingClientRect();
    openPopup(e.clientX - r.left + 12, e.clientY - r.top + 12);
  }

  /** Layer details from the layer tree: file, status and the live Lexicon card. */
  function showLayerInfo(l) {
    const ext = l.grid?.extent?.();
    setChildren(popup,
      el('button', { class: 'close', 'aria-label': 'Close', onclick: hidePopup, text: '×' }),
      el('div', { class: 'popup-title' }, el('span', { class: 'swatch', style: `background:${l.color}` }), el('b', { text: l.label })),
      l.group ? el('div', { class: 'muted', text: l.group }) : null,
      el('table', { class: 'kv' },
        l.file ? row('File', l.file) : null,
        ext ? row('Top', `${l.grid.zMax.toFixed(1)} m OD max`) : null,
        ext ? row('Base', `${l.grid.zMin.toFixed(1)} m OD min`) : null,
        l.voxel?.size ? row('Cell size', `${l.voxel.size[0]} × ${l.voxel.size[1]} m`) : null,
        l.status === 'error' ? row('Status', `Could not load: ${l.error}`) : null,
      ),
      vocabCard(l, { onChange: placePopup }),
      el('div', { class: 'popup-actions' },
        l.status !== 'error' ? el('button', { onclick: () => { solo(l); hidePopup(); }, text: 'Show only this layer' }) : null,
      ),
    );
    openPopup(12, 12);
  }

  let popupAt = [0, 0];
  function openPopup(x, y) {
    popupAt = [x, y];
    popup.hidden = false;
    placePopup();
  }
  /** Keep the popup inside the stage, also after its content grows (live vocabulary answers). */
  function placePopup() {
    if (popup.hidden) return;
    const r = stage.getBoundingClientRect();
    const w = popup.offsetWidth;
    const h = popup.offsetHeight;
    popup.style.left = `${Math.max(8, Math.min(popupAt[0], r.width - w - 8))}px`;
    popup.style.top = `${Math.max(8, Math.min(popupAt[1], r.height - h - 8))}px`;
  }
  function hidePopup() { popup.hidden = true; }

  // ---------------------------------------------------------------- tools
  function setTool(tool) {
    if (state.tool === 'section' && tool !== 'section') { state.draft = []; scene.setDraftPoints([]); }
    state.tool = tool;
    for (const b of topbar.querySelectorAll('.tool')) b.classList.toggle('active', b.dataset.tool === tool);
    canvasHost.dataset.tool = tool;
    hidePopup();
    updateHint();
  }
  function updateHint() {
    const t = state.tool;
    let content = null;
    if (t === 'borehole') content = ['Click the model to drill a virtual borehole.'];
    if (t === 'section') {
      const n = state.draft.length;
      content = [
        n === 0 ? 'Click the model to start a cross-section (point A).' : n === 1 ? 'Click to add point B.' : `${n} points. Click the last point again, press Enter or `,
        n >= 2 ? el('button', { class: 'primary small', onclick: () => finishSection(), text: 'Finish section' }) : null,
        n >= 1 ? el('button', { class: 'small', onclick: () => { state.draft.pop(); scene.setDraftPoints(state.draft); updateHint(); }, text: 'Undo point' }) : null,
        n >= 1 ? el('button', { class: 'small', onclick: () => { state.draft = []; scene.setDraftPoints([]); updateHint(); }, text: 'Cancel' }) : null,
      ];
    }
    setChildren(hint, ...(content ?? []).filter(Boolean));
    hint.hidden = !content;
  }

  // ---- virtual boreholes
  function drill(x, y) {
    const loaded = loadedLayers();
    if (!loaded.length) { toast('Layers are still loading.'); return; }
    const bh = computeBorehole(loaded, x, y);
    if (!bh.intervals.length) { toast('No model layers at that location.'); return; }
    const name = `BH${++state.bhCounter}`;
    const obj = scene.addBorehole(bh, name);
    state.boreholes.push({ name, bh, obj, partial: loaded.length < layers.filter((l) => l.supported).length });
    renderBoreholes();
    openDrawer('boreholes');
  }

  function renderBoreholes() {
    drawerTabs.querySelector('.badge').textContent = String(state.boreholes.length);
    const form = coordForm('Drill at', (x, y) => drill(x, y));
    if (!state.boreholes.length) {
      setChildren(boreholeBody, el('div', { class: 'empty' },
        el('p', {}, 'Choose ', el('b', { text: 'Virtual borehole' }), ' and click the model, or enter coordinates (', model.crs, '):'), form));
      return;
    }
    const cards = state.boreholes.map((b) => {
      const { bh } = b;
      return el('article', { class: 'bh-card' },
        el('header', {},
          el('b', { text: b.name }),
          el('span', { class: 'muted', text: ` E ${fmtE(bh.x)} N ${fmtE(bh.y)} · ground ${bh.groundLevel.toFixed(2)} m OD · TD ${bh.intervals.at(-1).depthBase.toFixed(1)} m` }),
          el('span', { class: 'spacer' }),
          el('button', { class: 'small', title: 'Centre the 3D view here', onclick: () => scene.focusOn(bh.x, bh.y, bh.groundLevel), text: 'Go to' }),
          el('button', { class: 'small', onclick: () => download(`${b.name}.csv`, boreholeCsv(bh), 'text/csv'), text: 'CSV' }),
          el('button', { class: 'small', title: 'Remove', onclick: () => { scene.removeObject(b.obj); state.boreholes = state.boreholes.filter((o) => o !== b); renderBoreholes(); }, text: '×' }),
        ),
        b.partial ? el('div', { class: 'note', text: 'Drilled while some layers were still loading: drill again for the full log.' }) : null,
        el('div', { class: 'bh-content' },
          renderBoreholeSvg(bh, { height: 260, width: 140 }),
          el('table', { class: 'bh-table' },
            el('thead', {}, el('tr', {}, ['Unit', 'Top', 'Base', 'Thick.', 'Depth'].map((h) => el('th', { text: h })))),
            el('tbody', {}, bh.intervals.map((iv) => el('tr', {},
              el('td', {}, el('span', { class: 'swatch', style: `background:${iv.color}` }), iv.label),
              el('td', { class: 'num', text: iv.top.toFixed(2) }),
              el('td', { class: 'num', text: iv.base.toFixed(2) }),
              el('td', { class: 'num', text: iv.thickness.toFixed(2) }),
              el('td', { class: 'num', text: `${iv.depthTop.toFixed(1)}–${iv.depthBase.toFixed(1)}` }),
            ))),
          ),
        ),
      );
    });
    setChildren(boreholeBody, 
      el('div', { class: 'drawer-toolbar' },
        form,
        el('span', { class: 'spacer' }),
        el('button', { class: 'small', onclick: () => download(`${slug(model.title)}-boreholes.csv`, state.boreholes.map((b, k) => (k ? boreholeCsv(b.bh).split('\n').slice(1).join('\n') : boreholeCsv(b.bh))).join(''), 'text/csv'), text: 'All as CSV' }),
        el('button', { class: 'small', onclick: () => { state.boreholes.forEach((b) => scene.removeObject(b.obj)); state.boreholes = []; renderBoreholes(); }, text: 'Clear all' }),
      ),
      el('div', { class: 'bh-cards' }, cards.reverse()),
    );
  }

  // ---- cross-sections
  function finishSection(points = state.draft) {
    if (!Array.isArray(points) || points.length < 2) return;
    const loaded = loadedLayers();
    if (!loaded.length) { toast('Layers are still loading.'); return; }
    let sec;
    try { sec = computeSection(loaded, points); } catch (err) { toast(err.message); return; }
    if (state.section) scene.removeObject(state.section.obj);
    state.section = { sec, obj: state.fence ? scene.addSectionFence(sec) : null, partial: loaded.length < layers.filter((l) => l.supported).length };
    state.draft = [];
    scene.setDraftPoints([]);
    if (state.cut && points.length !== 2) state.cut = false;
    applyCut();
    updateHint();
    renderSection();
    openDrawer('section');
  }

  function applyCut() {
    const s = state.section?.sec;
    scene.setSectionCut(state.cut && s && s.points.length === 2 ? { a: s.points[0], b: s.points[1], flip: state.cutFlip } : null);
    for (const l of layers) if (l.grid) scene.setLayerVisible(l.id, l.visible);
  }

  let sectionResize = null;
  function renderSection() {
    sectionResize?.disconnect();
    if (!state.section) {
      const aE = el('input', { type: 'number', placeholder: 'A easting', step: 'any' });
      const aN = el('input', { type: 'number', placeholder: 'A northing', step: 'any' });
      const bE = el('input', { type: 'number', placeholder: 'B easting', step: 'any' });
      const bN = el('input', { type: 'number', placeholder: 'B northing', step: 'any' });
      const b = model.bbox;
      setChildren(sectionBody, el('div', { class: 'empty' },
        el('p', {}, 'Choose ', el('b', { text: 'Cross-section' }), ' and click points on the model, or enter a line (', model.crs, '):'),
        el('form', { class: 'coord-form', onsubmit: (e) => {
          e.preventDefault();
          const inputs = [aE, aN, bE, bN];
          if (inputs.some((i) => i.value.trim() === '')) { toast('Enter an easting and northing for both A and B, or click points on the model.'); return; }
          const pts = [[+aE.value, +aN.value], [+bE.value, +bN.value]];
          if (pts.flat().every(Number.isFinite)) finishSection(pts);
        } },
          aE, aN, el('span', { text: '→' }), bE, bN, el('button', { class: 'primary small', type: 'submit', text: 'Draw section' })),
        el('p', { class: 'muted', text: `Model extent: E ${fmtE(b.xmin)}–${fmtE(b.xmax)}, N ${fmtE(b.ymin)}–${fmtE(b.ymax)}` }),
      ));
      return;
    }
    const { sec } = state.section;
    const veSel = el('select', { 'aria-label': 'Section vertical exaggeration', onchange: () => { state.sectionVe = veSel.value === 'auto' ? 'auto' : Number(veSel.value); draw(); } },
      ['auto', 1, 2, 5, 10, 20, 50, 100].map((v) => el('option', { value: v, selected: String(state.sectionVe) === String(v), text: v === 'auto' ? 'Fit' : `×${v}` })));
    const fenceCb = el('input', { type: 'checkbox', checked: state.fence });
    fenceCb.addEventListener('change', () => {
      state.fence = fenceCb.checked;
      scene.removeObject(state.section.obj);
      state.section.obj = state.fence ? scene.addSectionFence(sec) : null;
    });
    const twoPoint = sec.points.length === 2;
    const cutCb = el('input', { type: 'checkbox', checked: state.cut, disabled: !twoPoint });
    cutCb.addEventListener('change', () => { state.cut = cutCb.checked; applyCut(); });
    const flipBtn = el('button', { class: 'small', disabled: !twoPoint, title: 'Keep the other side of the model', onclick: () => { state.cutFlip = !state.cutFlip; applyCut(); }, text: 'Flip side' });
    const plot = el('div', { class: 'section-plot' });
    const legend = el('div', { class: 'legend' }, [...sec.layers].sort((a, b) => a.weight - b.weight).map((l) => el('span', { class: 'legend-item' }, el('span', { class: 'swatch', style: `background:${l.color}` }), l.label)));
    let svgNode = null;
    const draw = () => {
      const width = plot.clientWidth || sectionBody.clientWidth - 24;
      const height = Math.max(180, sectionBody.clientHeight - 110);
      const { svg } = renderSectionSvg(sec, {
        width, height, ve: state.sectionVe,
        onHover: (a, evt) => {
          if (!a) { tooltip.hidden = true; scene.setCursor(null); return; }
          scene.setCursor(a.x, a.y, a.z);
          setChildren(tooltip, 
            el('div', {}, el('b', { text: a.layer ? a.layer.label : '—' })),
            el('div', { class: 'muted', text: `${fmtDist(a.d)} · E ${fmtE(a.x)} N ${fmtE(a.y)}` }),
            el('div', { class: 'muted', text: `Z ${a.z.toFixed(1)} m OD` }),
          );
          const r = stage.getBoundingClientRect();
          tooltip.style.left = `${Math.min(evt.clientX - r.left + 14, r.width - 230)}px`;
          tooltip.style.top = `${Math.max(8, Math.min(evt.clientY - r.top - 70, r.height - 80))}px`;
          tooltip.hidden = false;
        },
        onClick: (a) => { drill(a.x, a.y); toast(`Drilled ${state.boreholes.at(-1)?.name ?? ''} at ${fmtDist(a.d)} along the section`); openDrawer('section'); },
      });
      svgNode = svg;
      setChildren(plot, svg);
    };
    setChildren(sectionBody, 
      el('div', { class: 'drawer-toolbar' },
        el('b', { text: `Section ${sec.points.map((_, k) => String.fromCharCode(65 + k)).join('–')}` }),
        el('span', { class: 'muted', text: ` ${fmtDist(sec.length)} · ${sec.layers.length} units` }),
        el('label', { class: 'inline' }, 'Vertical ', veSel),
        el('label', { class: 'inline', title: 'Draw the section as a fence in 3D' }, fenceCb, ' 3D fence'),
        el('label', { class: 'inline', title: twoPoint ? 'Hide the model on one side of the section line' : 'Only for straight (two-point) sections' }, cutCb, ' Cut model'),
        flipBtn,
        el('span', { class: 'spacer' }),
        el('button', { class: 'small', onclick: () => download(`${slug(model.title)}-section.csv`, sectionCsv(sec), 'text/csv'), text: 'CSV' }),
        el('button', { class: 'small', onclick: () => svgNode && download(`${slug(model.title)}-section.svg`, svgToString(svgNode), 'image/svg+xml'), text: 'SVG' }),
        el('button', { class: 'small', onclick: () => { scene.removeObject(state.section.obj); state.section = null; state.cut = false; applyCut(); renderSection(); }, text: 'Clear' }),
      ),
      state.section.partial ? el('div', { class: 'note', text: 'Drawn while some layers were still loading: redraw for all units.' }) : null,
      plot,
      legend,
    );
    sectionResize = new ResizeObserver(() => draw());
    sectionResize.observe(plot);
  }

  function coordForm(label, onSubmit) {
    const e = el('input', { type: 'number', placeholder: 'Easting', step: 'any', 'aria-label': 'Easting' });
    const n = el('input', { type: 'number', placeholder: 'Northing', step: 'any', 'aria-label': 'Northing' });
    return el('form', { class: 'coord-form', onsubmit: (ev) => { ev.preventDefault(); if (e.value && n.value) onSubmit(Number(e.value), Number(n.value)); } },
      e, n, el('button', { class: 'small primary', type: 'submit', text: label }));
  }

  function openDrawer(which) {
    state.drawer = which;
    drawer.classList.toggle('open', !!which);
    for (const b of drawerTabs.querySelectorAll('[data-drawer]')) b.classList.toggle('active', b.dataset.drawer === which);
    sectionBody.hidden = which !== 'section';
    boreholeBody.hidden = which !== 'boreholes';
    if (which === 'section' && !sectionBody.childElementCount) renderSection();
    if (which === 'boreholes' && !boreholeBody.childElementCount) renderBoreholes();
  }

  // ---------------------------------------------------------------- slice
  function renderSlice() {
    const b = model.bbox;
    const s = state.slice ?? { ...b };
    const enabled = el('input', { type: 'checkbox', checked: !!state.slice });
    const axis = (label, kMin, kMax, lo, hi, step, fmt) => {
      const a = el('input', { type: 'range', min: lo, max: hi, step, value: s[kMin], 'aria-label': `${label} minimum` });
      const z = el('input', { type: 'range', min: lo, max: hi, step, value: s[kMax], 'aria-label': `${label} maximum` });
      const out = el('output', { text: `${fmt(s[kMin])} – ${fmt(s[kMax])}` });
      const upd = () => {
        let v0 = Number(a.value), v1 = Number(z.value);
        if (v0 > v1 - step) { if (document.activeElement === a) v0 = v1 - step; else v1 = v0 + step; a.value = v0; z.value = v1; }
        s[kMin] = v0; s[kMax] = v1;
        out.textContent = `${fmt(v0)} – ${fmt(v1)}`;
        if (!enabled.checked) enabled.checked = true;
        state.slice = { ...s };
        scene.setSliceBox(state.slice);
      };
      a.addEventListener('input', upd); z.addEventListener('input', upd);
      return el('div', { class: 'slice-axis' }, el('div', { class: 'slice-head' }, el('b', { text: label }), out), a, z);
    };
    const span = Math.max(b.xmax - b.xmin, b.ymax - b.ymin);
    const hStep = Math.max(1, Math.round(span / 500));
    const zStep = Math.max(0.1, +((b.zmax - b.zmin) / 400).toFixed(1));
    enabled.addEventListener('change', () => { state.slice = enabled.checked ? { ...s } : null; scene.setSliceBox(state.slice); });
    setChildren(slicePanel, 
      el('p', { class: 'muted', text: 'Trim the model to look inside. Cut faces are drawn in each unit’s colour.' }),
      el('label', { class: 'inline' }, enabled, ' Slice the model'),
      axis('Easting', 'xmin', 'xmax', b.xmin, b.xmax, hStep, fmtE),
      axis('Northing', 'ymin', 'ymax', b.ymin, b.ymax, hStep, fmtE),
      axis('Elevation (m OD)', 'zmin', 'zmax', b.zmin, b.zmax, zStep, (v) => v.toFixed(1)),
      el('button', { class: 'small', onclick: () => { state.slice = null; scene.setSliceBox(null); renderSlice(); }, text: 'Reset slice' }),
    );
  }

  // ---------------------------------------------------------------- about
  function renderAbout() {
    const div = el('div', { class: 'description' });
    div.innerHTML = DOMPurify.sanitize(model.descriptionHtml, { ADD_ATTR: ['target'] });
    for (const a of div.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    const b = model.bbox;
    const sizes = [...new Set(layers.filter((l) => l.voxel).map((l) => l.voxel.size.join(' × ')))].join(', ');
    setChildren(aboutPanel, 
      el('h2', { text: model.title }),
      el('table', { class: 'kv' },
        row('Publisher', model.sourceName),
        row('Coordinates', model.crs),
        row('Extent', `E ${fmtE(b.xmin)}–${fmtE(b.xmax)}, N ${fmtE(b.ymin)}–${fmtE(b.ymax)}`),
        row('Elevation', `${b.zmin.toFixed(1)} to ${b.zmax.toFixed(1)} m OD`),
        row('Grid cell', `${sizes} m`),
        row('Units', String(layers.length)),
        row('Data', el('a', { href: model.projectUrl, target: '_blank', rel: 'noopener', text: model.mode === 'live' ? 'project.json (live)' : 'project.json (mirror)' })),
      ),
      div,
    );
  }

  // ---------------------------------------------------------------- misc UI
  function showTab(name) {
    for (const b of tabNav.children) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const p of [layersPanel, slicePanel, aboutPanel]) p.hidden = p.dataset.panel !== name;
  }
  function toggleHelp(v) { helpDlg.hidden = !v; }
  function showBanner({ title, body }) {
    setChildren(banner, el('b', { text: title }), el('p', { text: body }), el('button', { class: 'small', onclick: () => { banner.hidden = true; }, text: 'Dismiss' }));
    banner.hidden = false;
  }
  let toastTimer;
  function toast(msg) {
    let t = stage.querySelector('.toast');
    if (!t) { t = el('div', { class: 'toast', role: 'status' }); stage.append(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  const onKey = (e) => {
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'i') setTool('inspect');
    else if (k === 'b') setTool('borehole');
    else if (k === 's') setTool('section');
    else if (k === 'r') scene.resetView();
    else if (k === 'c') setSurface(state.surface === 'cells' ? 'smooth' : 'cells');
    else if (k === 'enter' && state.tool === 'section') finishSection();
    else if (k === 'backspace' && state.tool === 'section' && state.draft.length) { state.draft.pop(); scene.setDraftPoints(state.draft); updateHint(); }
    else if (k === 'escape') { if (!helpDlg.hidden) toggleHelp(false); else if (state.draft.length) { state.draft = []; scene.setDraftPoints([]); updateHint(); } else hidePopup(); }
  };
  window.addEventListener('keydown', onKey);

  renderLayers();
  renderSlice();
  renderAbout();
  showTab('Layers');
  setTool('inspect');
  openDrawer(null);
  renderSection();
  renderBoreholes();

  return {
    scene,
    state,
    layers,
    destroy() {
      window.removeEventListener('keydown', onKey);
      sectionResize?.disconnect();
      workers.forEach((w) => w.terminate());
      scene.dispose();
    },
  };
}

/** replaceChildren that skips null/false entries. */
function setChildren(node, ...kids) { node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false)); }
function row(k, v) { return el('tr', {}, el('th', { text: k }), el('td', {}, v)); }
function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function dataUrlToBlob(url) {
  const [head, data] = url.split(',');
  const bin = atob(data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: head.match(/:(.*?);/)[1] });
}
