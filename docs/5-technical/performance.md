---
title: Performance
status: current
updated: 2026-12-22
---

# Performance

> Sizes, timings and the choices that keep large models usable.

## Benchmarks

| Measure | Value | Notes |
|---------|-------|-------|
| Largest model (Holderness), Cells view | 30 units, 1.31 M cells, 15.8 M triangles | 16 MB of geometry (12 bytes a cell) |
| Largest model (Holderness), Smooth view | 5.24 M triangles | 106 MB of geometry |
| Smooth mesh build, largest model | 1.3 s | Node, single thread |
| Virtual borehole | 0.35 ms | Largest model |
| All BGS data | About 135 MB | Uncompressed JSON |
| `mgr.g3d` (Knowsley) | 769 KB raw, 248 KB gzipped | osgeodev and the Docker proxy both gzip |
| Site bundle | About 1 MB | `dist/`, no data |
| Docker image | About 95 MB | nginx on Alpine plus the site |

---

## Design Choices

| Choice | Effect |
|--------|--------|
| Web Worker pool (2–4) | Parsing and meshing never block the page |
| Instanced cell columns | One small box drawn once per cell; no per-cell vertices in memory |
| Smooth meshes on demand | Built only when the Smooth view is chosen, freed when it is left |
| Transferable buffers | Meshes move from workers without copying |
| Sparse row-run grids | Memory follows the cells that exist |
| 8-bit normals | A quarter of the memory of float normals |
| Release after upload | CPU copies are freed once the GPU has the mesh |
| Render on demand | Frames are drawn only when something changes |
| Ray-march picking | Picks never test millions of triangles |
| `autoload: false` | Units load only when shown, if the model asks for it |
| Lazy viewer | three.js loads only when a model opens |

---

## Network

| Path | Caching |
|------|---------|
| Static assets (Docker) | Hashed names, cached for a year |
| `index.html`, `sources.json`, `config.json` (Docker) | Revalidated on every load |
| Proxied model files (Docker) | 5 minutes in the browser; `GEO3D_CACHE_TTL` on the server |
| Vocabulary answers | In memory for the session |
