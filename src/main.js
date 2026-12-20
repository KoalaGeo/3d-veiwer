import './style.css';
import { mountCatalogue } from './catalogue/catalogueView.js';
import { loadSources, loadProject, explainAccessError, loadRuntimeConfig } from './data/catalogue.js';
import { el } from './viewer/panels.js';

const app = document.getElementById('app');
let current = null;
let routeSeq = 0;

async function route() {
  const seq = ++routeSeq;
  current?.destroy?.();
  current = null;
  window.__viewer = null;
  const m = location.hash.match(/^#\/model\/([^/]+)\/([^/?]+)/);
  if (!m) {
    document.title = 'Geo3D Model Explorer';
    current = await mountCatalogue(app);
    return;
  }
  const [, sourceId, projectId] = m.map(decodeURIComponent);
  app.replaceChildren(el('div', { class: 'loading-page' }, el('span', { class: 'spinner big' }), el('p', { text: 'Loading model…' })));
  try {
    if (!hasWebGL()) throw new Error('This browser does not support WebGL, which the 3D viewer needs.');
    const sources = await loadSources();
    const source = sources.find((s) => s.id === sourceId);
    if (!source) throw new Error(`Unknown data source "${sourceId}"`);
    const model = await loadProject(source, projectId);
    if (seq !== routeSeq) return;
    document.title = `${model.title} · Geo3D Model Explorer`;
    // The viewer (three.js) is loaded only when a model is opened.
    const { mountViewer } = await import('./viewer/viewerView.js');
    if (seq !== routeSeq) return;
    current = mountViewer(app, model);
    window.__viewer = current; // handy for debugging in the console
  } catch (err) {
    if (seq !== routeSeq) return;
    const { title, body } = explainAccessError(err);
    app.replaceChildren(el('div', { class: 'error-page' },
      el('h1', { text: title }), el('p', { text: body }), el('a', { href: '#/', class: 'button', text: '← Back to all models' })));
  }
}

function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

// config.json says whether this deployment proxies the data hosts; read it before any data.
loadRuntimeConfig().then(() => {
  window.addEventListener('hashchange', route);
  route();
});
