#!/usr/bin/env node
// Mirror Geo3D catalogues (projectsList.json -> project.json -> .g3d assets) into public/data/
// so the static site can serve them from its own origin.
//
// Why: the BGS MinIO endpoint only sends `Access-Control-Allow-Origin: https://geo3d.pgi.gov.pl`,
// so a browser page on any other origin (e.g. GitHub Pages) cannot read it directly.
// This script runs server-side (locally or in GitHub Actions), where CORS does not apply.
//
// Usage: node scripts/mirror.mjs [--out public/data] [--source bgs] [--only 67,130]

import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRef } from '../src/data/urls.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const outRoot = join(root, args.out ?? 'public/data');
const CONCURRENCY = Number(args.concurrency ?? 4);

const { sources } = JSON.parse(await readFile(join(root, 'public/sources.json'), 'utf8'));
const only = args.only ? new Set(String(args.only).split(',').map((s) => s.trim())) : null;

let totalBytes = 0;
for (const source of sources) {
  if (args.source && args.source !== source.id) continue;
  console.log(`\n== ${source.name} (${source.id})`);
  const sourceDir = join(outRoot, source.id);
  await rm(sourceDir, { recursive: true, force: true });

  const list = await fetchJson(source.projectsList);
  const items = [];
  for (const item of list.items ?? []) {
    if (only && !only.has(String(item.id))) continue;
    const projectUrl = resolveRef(item.url, source.projectsList);
    const folder = projectFolder(projectUrl, item.id);
    try {
      const project = await fetchJson(projectUrl);
      const assets = [];
      for (const layer of project.layers ?? []) {
        if (layer.type !== 'model' || !layer.src?.indices) continue;
        const assetUrl = resolveRef(layer.src.indices, projectUrl);
        // Store as .json so static hosts (GitHub Pages) serve it gzip-compressed.
        const local = 'assets/' + safeName(posix.basename(new URL(assetUrl).searchParams.get('prefix') ?? new URL(assetUrl).pathname)) + '.json';
        assets.push({ assetUrl, local });
        layer.src.indices = local;
      }
      const dir = join(sourceDir, folder);
      await mkdir(join(dir, 'assets'), { recursive: true });
      let bytes = 0;
      await pool(assets, CONCURRENCY, async ({ assetUrl, local }) => {
        const buf = await fetchBuffer(assetUrl);
        bytes += buf.length;
        await writeFile(join(dir, local), buf);
      });
      project._mirror = { from: projectUrl, at: new Date().toISOString() };
      await writeFile(join(dir, 'project.json'), JSON.stringify(project));
      totalBytes += bytes;
      items.push({ ...item, url: `${folder}/project.json`, sourceUrl: projectUrl });
      console.log(`  ok  ${item.id} ${item.title} — ${assets.length} layers, ${(bytes / 1e6).toFixed(1)} MB`);
    } catch (err) {
      // Keep going: one broken project must not take the whole site down.
      console.error(`  FAIL ${item.id} ${item.title}: ${err.message}`);
      process.exitCode = 1;
    }
  }
  await mkdir(sourceDir, { recursive: true });
  await writeFile(
    join(sourceDir, 'projectsList.json'),
    JSON.stringify({ ...list, items, _mirror: { from: source.projectsList, at: new Date().toISOString() } }, null, 1),
  );
}
console.log(`\nMirrored ${(totalBytes / 1e6).toFixed(1)} MB of model data into ${outRoot}`);

// ---------------------------------------------------------------------------

function projectFolder(projectUrl, id) {
  const u = new URL(projectUrl);
  const p = u.searchParams.get('prefix') ?? u.pathname;
  const parts = p.split('/').filter(Boolean);
  const folder = parts.length >= 2 ? parts[parts.length - 2] : `project_${id}`;
  return safeName(folder);
}

function safeName(s) {
  return String(s).replace(/[^A-Za-z0-9._-]/g, '_');
}

async function fetchWithRetry(url, tries = 4) {
  let lastErr;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'geo3d-model-viewer-mirror' } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return res;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  throw lastErr;
}

async function fetchJson(url) {
  const res = await fetchWithRetry(url);
  return res.json();
}

async function fetchBuffer(url) {
  const res = await fetchWithRetry(url);
  return Buffer.from(await res.arrayBuffer());
}

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      out[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
    }
  }
  return out;
}
