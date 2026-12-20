// Landing page: map of model footprints + model cards, read live from each source's projectsList.json.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import proj4 from 'proj4';
import DOMPurify from 'dompurify';
import { el } from '../viewer/panels.js';
import { loadSources, loadProjectsList, loadProject, explainAccessError } from '../data/catalogue.js';

proj4.defs('EPSG:27700', '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs');

export async function mountCatalogue(host) {
  const mapDiv = el('div', { class: 'cat-map', role: 'region', 'aria-label': 'Map of model areas' });
  const list = el('div', { class: 'cat-list' });
  const filter = el('input', { type: 'search', placeholder: 'Filter models…', 'aria-label': 'Filter models' });
  const statusLine = el('p', { class: 'muted cat-status', text: 'Loading model catalogue…' });
  host.replaceChildren(
    el('div', { class: 'catalogue' },
      el('header', { class: 'cat-header' },
        el('div', {},
          el('h1', { text: 'Geo3D Model Explorer' }),
          el('p', { class: 'lead', text: 'Open 3D geological models in your browser. Turn units on and off, slice the model, drill virtual boreholes and draw cross-sections.' }),
        ),
        filter,
      ),
      el('div', { class: 'cat-body' }, el('div', { class: 'cat-cards' }, statusLine, list), mapDiv),
      el('footer', { class: 'cat-footer' },
        'Model data © the publishers listed on each model; this viewer reads it live from their servers. ',
        'Data format and viewing concepts follow the ', el('a', { href: 'https://geo3d.pgi.gov.pl/', target: '_blank', rel: 'noopener', text: 'Geo3D' }), ' system by the Polish Geological Institute and the ',
        el('a', { href: 'https://geomodels.auscope.org.au', target: '_blank', rel: 'noopener', text: 'AuScope 3D Geological Models Portal' }), '.',
      ),
    ),
  );

  const map = L.map(mapDiv, { scrollWheelZoom: true, zoomSnap: 0.25 }).setView([54.3, -2.5], 5.5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const ro = new ResizeObserver(() => map.invalidateSize());
  ro.observe(mapDiv);

  const entries = [];
  let sources;
  try {
    sources = await loadSources();
  } catch (err) {
    statusLine.textContent = `Could not read sources.json: ${err.message}`;
    return { destroy: () => { ro.disconnect(); map.remove(); } };
  }

  const bounds = L.latLngBounds([]);
  for (const source of sources) {
    let res;
    try {
      res = await loadProjectsList(source);
    } catch (err) {
      const { title, body } = explainAccessError(err);
      list.append(el('div', { class: 'banner static' }, el('b', { text: title }), el('p', { text: body })));
      continue;
    }
    for (const item of res.list.items ?? []) {
      const href = `#/model/${encodeURIComponent(source.id)}/${encodeURIComponent(item.id)}`;
      const desc = el('p', { class: 'card-desc' });
      desc.textContent = stripHtml(item.description ?? '');
      const strip = el('div', { class: 'strata', 'aria-hidden': 'true' });
      const meta = el('div', { class: 'card-meta muted', text: source.shortName ?? source.name });
      const card = el('a', { class: 'card', href },
        item.thumbnail ? el('img', { src: item.thumbnail, alt: '', loading: 'lazy' }) : strip,
        el('div', { class: 'card-text' }, el('h2', { text: item.title }), desc, meta),
      );
      list.append(card);
      const entry = { item, source, card, rect: null, text: `${item.title} ${item.description ?? ''}`.toLowerCase() };
      entries.push(entry);
      // Footprint + layer colours come from project.json (small, fetched in parallel).
      loadProject(source, item.id).then((model) => {
        strip.replaceChildren(...model.layers.slice(0, 40).map((l) => el('span', { style: `background:${l.color}`, title: l.label })));
        meta.textContent = `${source.shortName ?? source.name} · ${model.layers.length} units · ${model.crs}`;
        const b = model.bbox;
        if (!b || model.crs !== 'EPSG:27700') return;
        const corners = [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]].map(([x, y]) => {
          const [lon, lat] = proj4('EPSG:27700', 'EPSG:4326', [x, y]);
          return [lat, lon];
        });
        const rect = L.polygon(corners, { color: '#1f5f8b', weight: 2, fillOpacity: 0.15 }).addTo(map);
        rect.bindTooltip(DOMPurify.sanitize(item.title), { sticky: true });
        rect.on('click', () => { location.hash = href; });
        rect.on('mouseover', () => card.classList.add('hover'));
        rect.on('mouseout', () => card.classList.remove('hover'));
        card.addEventListener('mouseenter', () => rect.setStyle({ weight: 4, fillOpacity: 0.35 }));
        card.addEventListener('mouseleave', () => rect.setStyle({ weight: 2, fillOpacity: 0.15 }));
        entry.rect = rect;
        bounds.extend(rect.getBounds());
        map.fitBounds(bounds.pad(0.25), { maxZoom: 9 });
      }).catch(() => { meta.textContent += ' · details unavailable'; });
    }
    statusLine.textContent = `${entries.length} models · read ${res.mode === 'live' ? 'live from' : 'from a mirror of'} ${new URL(res.baseUrl, location.href).host}`;
  }
  if (!entries.length && !list.querySelector('.banner')) statusLine.textContent = 'No models found.';

  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    for (const e of entries) {
      const show = !q || e.text.includes(q);
      e.card.hidden = !show;
      if (e.rect) e.rect.setStyle({ opacity: show ? 1 : 0.15, fillOpacity: show ? 0.15 : 0.02 });
    }
  });

  return { destroy: () => { ro.disconnect(); map.remove(); } };
}

function stripHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = DOMPurify.sanitize(html);
  return d.textContent ?? '';
}
