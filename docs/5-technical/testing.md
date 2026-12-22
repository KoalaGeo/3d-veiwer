---
title: Testing
status: current
updated: 2026-12-22
---

# Testing

> How the viewer is checked, from unit tests to the running container.

## Unit Tests

```bash
npm test
```

The tests use Node's built-in runner (`node --test`) and need no browser.

| Test | What it checks |
|------|----------------|
| `resolveRef` | Relative assets resolve inside a MinIO `?prefix=` |
| `pickLang`, `normaliseCrs` | Language maps and `27700` → `EPSG:27700` |
| `parseG3dText` | NUL-filled files fail with a clear message |
| Cell sampling | One value over the whole cell, out to its outer edge; shared edges go east/north |
| Smooth sampling | Interpolation between cell centres, following the mesh triangles with a missing corner |
| Cell indices | Instance order matches the grid's storage order |
| Mesh closure | Every edge used exactly twice; wall normals point outwards; built later = built with the load |
| Stepped section | Cut at every cell edge, one flat step per cell, fallback to regular sampling |
| Picking | Finds a column out to its outer edge; the smooth surface stops at the cell centres |
| Virtual borehole | Units stack top-down with correct depths and CSV |
| Cross-section | Polyline sampling and unit runs |
| Vocabulary codes | File-name codes, PID `.html` links, name agreement |
| Vocabulary client | JSON-LD parsing, linked labels, cache, unknown PIDs |
| Name suggestions | Fallback to the longest distinctive word |
| Runtime config | Proxy prefix only for listed hosts; unsafe values rejected |

The Docker build and the GitHub Pages workflow both run `npm test` and stop if it fails.

---

## Browser Checks

Browser checks run with Playwright and headless Chromium against `npm run dev` or the container.
They are run by hand and are not in the repository.

| Check | Expected |
|-------|----------|
| Catalogue | 8 cards, "read live from osgeodev.bgs.ac.uk" |
| Knowsley (model 67) | 14 units ready |
| Borehole at E 341,581 N 398,495 | 3 units, Sherwood Sandstone base at −10.13 m OD |
| Section | Units drawn, hover readout, cut works |
| Unreadable unit file (e.g. all NUL bytes) | That unit reported as unavailable, the rest load |
| Vocabulary card | Found, missing, rock-type, digit-suffix and mismatch cases |
| Container | No CSP errors; osgeodev requests go through `/__live/` |

---

## Container Checks

| Check | Command | Expected |
|-------|---------|----------|
| Health | `curl localhost:8080/healthz` | `ok` |
| Runtime config | `curl localhost:8080/config.json` | `{"liveProxy":"__live/"}` |
| Cache | Request one `.g3d` twice | `X-Cache-Status: MISS`, then `HIT` |
| Read-only proxy | `curl -X POST …/__live/…` | 403 |
| Narrow proxy | Any other path or host under `/__live/` | 404 |
| Proxy off | `GEO3D_LIVE_PROXY=off` | `config.json` gives `null`; `/__live/` gives 404 |
| Bad setting | `GEO3D_CACHE_TTL=forever` | Container exits with a message |
