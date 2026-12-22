// Loading catalogues (projectsList.json), projects (project.json) and asset URLs.
//
// Data is read live from the publisher (e.g. osgeodev.bgs.ac.uk) when the page opens.
// Helpers for when the browser is not allowed to read it directly (CORS):
//  - `npm run dev` proxies the live hosts through the Vite dev server (see vite.config.js);
//  - a deployment can proxy them on its own origin and say so in config.json (the Docker image
//    does this; see docker/ and docs/5-technical/docker.md);
//  - a source may name a `mirror` (built by scripts/mirror.mjs), tried only if present.

import { resolveRef, pickLang, normaliseCrs } from './urls.js';

/** Hosts that a same-origin proxy may serve, at `<liveProxy><host><path>?<query>`. */
export const PROXIED_HOSTS = ['osgeodev.bgs.ac.uk'];

/**
 * Deployment settings read from config.json next to index.html. GitHub Pages ships the default
 * (no proxy); the Docker image serves its own config.json with `liveProxy: "__live/"`.
 * `liveProxy` is a path relative to the page, so the site also works under a sub-path.
 */
const runtime = { liveProxy: null };

/** Load config.json once, before any data is fetched. Missing or invalid files mean defaults. */
export async function loadRuntimeConfig(fetchImpl = (...a) => fetch(...a)) {
  try {
    const res = await fetchImpl(new URL('config.json', document.baseURI), { cache: 'no-store' });
    if (res.ok) setRuntimeConfig(await res.json());
  } catch {
    // No config.json (or not JSON): keep the defaults.
  }
  return { ...runtime };
}

/** Set runtime options; unknown keys are ignored and `liveProxy` must be a relative path. */
export function setRuntimeConfig(cfg = {}) {
  const p = cfg?.liveProxy;
  runtime.liveProxy = typeof p === 'string' && /^[A-Za-z0-9._~/-]*\/$/.test(p) && !p.startsWith('//') ? p : null;
}

export class DataAccessError extends Error {
  /** @param {string} message @param {{url:string, kind:'blocked'|'http'|'parse', status?:number}} info */
  constructor(message, info) {
    super(message);
    this.name = 'DataAccessError';
    Object.assign(this, info);
  }
}

/**
 * The URL to actually request: same as `url`, except for proxied hosts when a proxy is available
 * (the dev server in `npm run dev`, or `liveProxy` from config.json).
 */
export function fetchUrl(url) {
  const u = new URL(url, location.href);
  const prefix = import.meta.env?.DEV ? '/__live/' : runtime.liveProxy;
  if (prefix && PROXIED_HOSTS.includes(u.host)) {
    return new URL(`${prefix}${u.host}${u.pathname}${u.search}`, document.baseURI).href;
  }
  return u.href;
}

export async function getJson(url) {
  let res;
  try {
    res = await fetch(fetchUrl(url));
  } catch {
    // fetch() rejects with a bare TypeError for CORS refusals and network failures alike.
    throw new DataAccessError(`The browser could not read ${new URL(url, location.href).host}`, { url, kind: 'blocked' });
  }
  if (!res.ok) throw new DataAccessError(`HTTP ${res.status} for ${url}`, { url, kind: 'http', status: res.status });
  try {
    return await res.json();
  } catch {
    throw new DataAccessError(`Not valid JSON: ${url}`, { url, kind: 'parse' });
  }
}

let sourcesPromise;
export function loadSources() {
  sourcesPromise ??= fetch(new URL('sources.json', document.baseURI))
    .then((r) => r.json())
    .then((j) => j.sources);
  return sourcesPromise;
}

const listCache = new Map();
/**
 * @returns {Promise<{list:any, baseUrl:string, mode:'live'|'mirror', liveError?:DataAccessError}>}
 */
export function loadProjectsList(source) {
  if (!listCache.has(source.id)) listCache.set(source.id, fetchProjectsList(source));
  return listCache.get(source.id);
}

async function fetchProjectsList(source) {
  const live = source.projectsList;
  const mirror = source.mirror ? new URL(source.mirror, document.baseURI).href : null;
  const order = source.prefer === 'mirror' && mirror ? [mirror, live] : [live, mirror];
  let liveError;
  let lastError;
  for (const url of order) {
    if (!url) continue;
    try {
      const list = await getJson(url);
      return { list, baseUrl: url, mode: url === live ? 'live' : 'mirror', liveError };
    } catch (err) {
      if (url === live) liveError = err;
      lastError = err;
    }
  }
  throw liveError ?? lastError;
}

const projectCache = new Map();
/** Load and normalise one project of a source. */
export function loadProject(source, projectId) {
  const key = `${source.id}/${projectId}`;
  if (!projectCache.has(key)) projectCache.set(key, fetchProject(source, projectId));
  return projectCache.get(key);
}

async function fetchProject(source, projectId) {
  const { list, baseUrl, mode } = await loadProjectsList(source);
  const item = (list.items ?? []).find((it) => String(it.id) === String(projectId));
  if (!item) throw new DataAccessError(`No project ${projectId} in ${source.name}`, { url: baseUrl, kind: 'http', status: 404 });
  const projectUrl = resolveRef(item.url, baseUrl);
  const raw = await getJson(projectUrl);
  return normaliseProject(raw, { projectUrl, item, mode, source });
}

/** Turn a Geo3D project.json into the shape the viewer uses. */
export function normaliseProject(raw, { projectUrl, item, mode, source }) {
  const lang = raw.language || 'en';
  const g = raw.config?.global ?? {};
  const bbox = g.bbox;
  const voxels = new Map((raw.voxelGroups ?? []).map((v) => [v.id, v]));
  const groups = [];
  const layers = [];
  for (const l of raw.layers ?? []) {
    if (l.type === 'group') {
      groups.push({ id: l.id, label: pickLang(l.label, lang), weight: l.weight ?? 0, autoload: l.autoload !== false });
    } else if (l.type === 'model' && l.src) {
      const vg = voxels.get(l.src.voxelId) ?? raw.voxelGroups?.[0];
      const supported = (l.src.type ?? 'sgrid') === 'sgrid' && (l.src.dataType ?? 'text') === 'text';
      layers.push({
        id: l.id,
        label: pickLang(l.label, lang),
        color: l.color || '#999999',
        groupId: l.groupId,
        weight: l.weight ?? 0,
        autoload: l.autoload !== false,
        url: resolveRef(l.src.indices, projectUrl),
        file: String(l.src.indices).split('/').pop(),
        voxel: vg ? { origin: vg.origin, size: vg.size } : null,
        supported: supported && !!vg,
        sourceId: source.id,
      });
    }
  }
  groups.sort((a, b) => a.weight - b.weight);
  layers.sort((a, b) => a.weight - b.weight);
  for (const layer of layers) layer.group = groups.find((gr) => gr.id === layer.groupId)?.label ?? '';
  const scaleZ = raw.config?.features?.scaleZ?.config ?? {};
  return {
    id: raw.id ?? item.id,
    sourceId: source.id,
    sourceName: source.name,
    title: pickLang(raw.title, lang) || item.title,
    descriptionHtml: pickLang(raw.description, lang) || item.description || '',
    crs: normaliseCrs(g.crs),
    bbox: bbox && { xmin: bbox.min.x, ymin: bbox.min.y, zmin: bbox.min.z, xmax: bbox.max.x, ymax: bbox.max.y, zmax: bbox.max.z },
    scaleZ: { min: scaleZ.min ?? 1, max: scaleZ.max ?? 50, default: scaleZ.default ?? 10, step: scaleZ.step ?? 1 },
    groups,
    layers,
    projectUrl,
    mode,
  };
}

/** Human explanation for a failure to read a data host. */
export function explainAccessError(err) {
  if (!(err instanceof DataAccessError)) return { title: 'Something went wrong', body: String(err?.message ?? err) };
  const host = safeHost(err.url);
  if (err.kind === 'blocked') {
    return {
      title: `Your browser was not allowed to read data from ${host}`,
      body:
        `${host} publishes these models, but the browser would not let this page (${location.origin}) ` +
        `read them. Usually the server's CORS header does not allow this site; a network or proxy ` +
        `failure looks the same. The fix for CORS is on the data server: send ` +
        `"Access-Control-Allow-Origin: *" (or this site's origin) on GET responses. ` +
        `Meanwhile, run the viewer with Docker ("docker compose up") or locally with "npm run dev"; ` +
        `both proxy the data.`,
    };
  }
  if (err.kind === 'http') return { title: `The data server returned an error (${err.status})`, body: err.url };
  return { title: 'The data could not be read', body: err.message };
}

function safeHost(url) {
  try { return new URL(url, location.href).host; } catch { return url; }
}
