---
title: Architecture
status: current
updated: 2026-12-22
---

# Architecture

> How data moves from the publisher to the screen.

## System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                  Publisher (osgeodev.bgs.ac.uk)              │
│  projectsList.json → <project>/project.json → assets/*.g3d   │
└─────────────────────┬───────────────────────────────────────┘
                      │ direct (needs CORS), or through a proxy:
                      │ Vite dev server · Docker nginx (/__live/)
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                    Catalogue (main thread)                   │
│  sources.json + config.json → projects list → map and cards │
└─────────────────────┬───────────────────────────────────────┘
                      │ #/model/<source>/<id>
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                  Worker pool (2–4 Web Workers)               │
│  fetch .g3d → parse → sparse grid + closed mesh (top, base,  │
│  walls) → transferred to the main thread                     │
└─────────────────────┬───────────────────────────────────────┘
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                      Viewer (main thread)                    │
│  three.js scene · clipping (slice box, section cut) · picking│
│  boreholes · sections · SVG panels · vocabulary card         │
└─────────────────────┬───────────────────────────────────────┘
                      │ on demand
                      ▼
┌─────────────────────────────────────────────────────────────┐
│                 BGS vocabularies (data.bgs.ac.uk)            │
│  /object (JSON-LD) for an entry · /sparql for name search    │
└─────────────────────────────────────────────────────────────┘
```

---

## Directory Structure

```
3d-veiwer/
├── index.html                    # Page shell
├── public/
│   ├── sources.json              # Publishers to list (see 2-specification/configuration.md)
│   └── config.json               # Runtime settings; the Docker image serves its own
├── src/
│   ├── main.js                   # Hash router, runtime config, WebGL check
│   ├── style.css
│   ├── data/
│   │   ├── urls.js               # URL resolution (MinIO ?prefix=), labels, CRS
│   │   ├── catalogue.js          # Sources, projects, proxy rewriting, error text
│   │   └── vocab.js              # Lexicon/RCS codes, PIDs, data.bgs.ac.uk client
│   ├── catalogue/
│   │   └── catalogueView.js      # Map and cards
│   └── viewer/
│       ├── viewerView.js         # Viewer UI
│       ├── scene.js              # three.js scene, clipping, markers
│       ├── layerWorker.js        # Worker: fetch + parse + build
│       ├── layerBuild.js         # Grid → sparse storage + closed mesh
│       ├── grid.js               # Sparse grid lookup and interpolation
│       ├── picking.js            # Ray-marching picks
│       ├── analysis.js           # Boreholes, sections, CSV
│       ├── panels.js             # SVG section and log
│       └── vocabCard.js          # Live Lexicon card
├── docker/                       # nginx config, template and start-up script
├── Dockerfile
├── compose.yaml
├── scripts/mirror.mjs            # Optional data mirror
├── test/core.test.js
└── docs/                         # This documentation
```

---

## Key Design Decisions

### Sparse Grids

Each `.g3d` file becomes a `SparseGrid`: one row of runs per grid row, plus `top` and `base` arrays.
Memory grows with the cells that exist, not with the bounding box.

### Closed Meshes

Every unit is a closed solid: top surface, base surface and side walls along the boundary edges.
Each edge is used exactly twice, which the tests check. Normals are stored as 8-bit integers, and
CPU-side arrays are released once the GPU has them.

### One Triangulation

Interpolation in `grid.js` uses the same triangles (a, b, d) and (a, d, c) that the mesh uses,
including cells with a missing corner. Boreholes, sections and picks therefore match the 3D view.

### Solid Cut Faces

Seven clipping planes (six for the slice box, one for the section cut) trim the model. A back-face
"cap" pass draws the inside of each unit in its own colour, so cuts look solid.

### Picking Without Triangles

Picking marches the ray through the grids and refines the hit by bisection. It never tests millions
of triangles, and it respects the slice box and section cut.

### Local Frame

The scene uses X = easting − centre, Y = elevation × exaggeration, Z = −(northing − centre). Large
national-grid coordinates never reach the GPU.

---

## Data Access Paths

| Path | When | How |
|------|------|-----|
| Direct | GitHub Pages and other static hosts (osgeodev allows any origin) | `fetch()` to the publisher |
| Dev proxy | `npm run dev` | Vite proxies `/__live/<host>/…` |
| Docker proxy | `docker compose up` | nginx proxies `/__live/osgeodev.bgs.ac.uk/…`, with a cache |
| Mirror | `MIRROR_DATA=true` at build time | Files copied into the site, used only if live fails |

See [Data Access](../5-technical/data-access.md).
