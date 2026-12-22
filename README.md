# Geo3D Model Explorer

A static web viewer for 3D geological models published in the **Geo3D** format: the format of
the [PGI Geo3D viewer](https://geo3d.pgi.gov.pl/), which BGS uses to publish its models. It reads
the British Geological Survey's published models **live** from
`https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=projectsList.json`,
when the page opens. It needs no server and no copy of the data, so it can be hosted on
GitHub Pages.

Inspired by the [PGI Geo3D viewer](https://geo3d.pgi.gov.pl/) and the
[AuScope 3D Geological Models Portal](https://github.com/AuScope/geomodelportal).

## Quick Start

```bash
# Docker: site + same-origin proxy for the BGS data (works today, whatever osgeodev's CORS header)
docker compose up -d          # http://localhost:8080

# Development with live reload
npm install && npm run dev    # http://localhost:5173
```

📚 Full documentation: [docs/README.md](docs/README.md) (vision, specifications, features, roadmap,
setup, Docker and deployment).

## Features

- **Model catalogue**: a map of model footprints plus cards with descriptions, read from `projectsList.json`.
- **3D view** (three.js): each geological unit is a closed solid (top, base and side walls) built from the
  Geo3D grid. You can set vertical exaggeration, rotate, pan and zoom, view from above, and see a north arrow.
- **Layer tree**: units grouped as in the model (e.g. Artificial / Superficial / Bedrock). Each unit has
  show/hide, opacity and "solo".
- **Virtual borehole**: click the model, or type an easting/northing. The log lists each unit with its top
  and base (m OD), thickness, and depth below ground. You get a graphic log and a coloured core in 3D,
  and can download CSV.
- **Cross-section**: click two or more points, or type a line. You get an SVG section with selectable
  vertical exaggeration, a hover readout linked to a cursor in 3D, a 3D "fence", an optional cut of the
  model along the line, CSV/SVG download, and click-to-drill.
- **Slice box**: trim by easting, northing and elevation. Cut faces are drawn solid in each unit's colour.
- **Inspect**: click a unit for its name and the depths at that point.
- **Live BGS Lexicon lookup** (BGS models): the inspect popup, and the **info** button on each row of the
  layer tree, show what the unit is, read live from [data.bgs.ac.uk](https://data.bgs.ac.uk): name, rank,
  age, parent unit, lithology and definition, plus the Rock Classification Scheme rock type when the file
  name carries one (`ALV-XSZC.g3d`). Every name links to its persistent identifier (PID) with `.html`
  added, which redirects to the page on the BGS vocabulary server (vocab.bgs.ac.uk).
  - Codes are **inferred from layer file names** (`alv_1.g3d` → ALV, `w_ssg.g3d` → SSG, `peat3.g3d` →
    PEAT3, then PEAT). The card says so.
  - If a code has no Lexicon entry (e.g. `CHLK`), the card lists Lexicon units whose names match the
    layer's name, from the data.bgs.ac.uk SPARQL endpoint, clearly marked as unconfirmed suggestions.
  - If the entry's name shares no distinctive word with the layer's name, the card warns that the
    inferred code may be the wrong unit. Deprecated Lexicon entries are tagged.
  - Across the 8 current BGS models (178 layers), 162 codes resolve, 15 do not (14 of those get name
    suggestions), and 13 resolved codes get the name-mismatch warning.
  - data.bgs.ac.uk sends CORS headers for any origin, so this works from GitHub Pages as it is. BGS
    vocabulary content is shown to the user only; see the
    [BGS TDM policy](https://data.bgs.ac.uk/licences/tdm-policy.json) before reusing it.
- **About**: the model's description, sanitised, with extent, grid size, CRS and a link to the source data.

Section and borehole values are interpolated on exactly the triangles drawn in 3D, so the 2D and 3D
views agree.

## Data format (as published by BGS)

```
projectsList.json            {"items":[{"id":67,"title":…,"url":".../067_Knowsley/project.json"}]}
<project>/project.json       layers (groups + models), colours, voxelGroups (grid origin & cell size), bbox, CRS
<project>/assets/<unit>.g3d  JSON array [i, j, top, base, i, j, top, base, …]
```

Node `(i, j)` lies at `origin + (i·size_x, j·size_y)`: the `origin` is the centre of cell (0,0),
in EPSG:27700 for BGS. `top` and `base` are elevations in m OD. On MinIO, relative asset paths are
resolved *inside* the `?prefix=` parameter (see `src/data/urls.js`).

## ⚠️ Browser access (CORS): needs one change on the BGS server

`osgeodev.bgs.ac.uk` currently answers every request with

```
Access-Control-Allow-Origin: https://geo3d.pgi.gov.pl
```

whatever origin asks. So browsers only let the PGI site read the data. A copy of this viewer on
`https://<user>.github.io` will show a clear "blocked by CORS" message until BGS changes that
header to either

```
Access-Control-Allow-Origin: *
```

(simplest; the data is already public and no cookies are needed), or to an allow-list that echoes
back the requesting origin when it is PGI's or this site's. Nothing in the viewer needs to change
after that.

While waiting there are three workarounds:

1. **Docker works today:** `docker compose up -d` serves the site with nginx and proxies osgeodev on
   the same origin, with a cache. See [docs/5-technical/docker.md](docs/5-technical/docker.md).
2. **Local development works today:** `npm run dev` proxies osgeodev through the Vite dev server.
3. **Optional mirror (off by default):** set the repository variable `MIRROR_DATA=true`. The Pages
   build then copies the data (~135 MB) into the site as a fallback. Check the data licence first:
   the model descriptions say "© UKRI British Geological Survey. All rights reserved".

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173 (live data via the dev proxy; honours HTTPS_PROXY)
npm test           # unit tests (grid sampling, mesh closure, borehole, section, URL resolution)
npm run build      # static site in dist/
```

## Run with Docker

```bash
cp .env.example .env          # optional: change the port, proxy or cache settings
docker compose up -d          # build and start on http://localhost:8080
docker compose --profile dev up dev   # or: dev server with live reload on :5173
```

The image builds and tests the site, then serves it with nginx as a non-root user on a read-only
filesystem. `/__live/osgeodev.bgs.ac.uk/…` is a narrow, read-only proxy (GET only, one endpoint)
with a one-hour cache, and `/config.json` tells the page to use it. Details:
[docs/5-technical/docker.md](docs/5-technical/docker.md).

## Deploy to GitHub Pages

1. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Merge to `main` (or run the "Deploy to GitHub Pages" workflow on `main`). The site appears at
   `https://<owner>.github.io/<repo>/`.

## Adding another publisher

Add an entry to `public/sources.json`:

```json
{ "id": "xyz", "name": "Some Survey", "shortName": "XYZ",
  "projectsList": "https://example.org/geo3d/projectsList.json", "prefer": "live" }
```

Its server must send a CORS header that allows this site.

## Code map

| Path | What |
| --- | --- |
| `src/data/urls.js` | URL resolution (incl. MinIO `?prefix=`), multilingual labels, CRS |
| `src/data/catalogue.js` | Loading sources / projectsList / project.json; error explanations |
| `src/viewer/layerBuild.js` | Grid → sparse storage + closed mesh (runs in a Web Worker) |
| `src/viewer/grid.js` | Sparse grid lookup and mesh-consistent interpolation |
| `src/viewer/analysis.js` | Virtual borehole and cross-section computation, CSV export |
| `src/viewer/picking.js` | Mouse picking by ray-marching the grids |
| `src/viewer/scene.js` | three.js scene, clipping (slice/cut) with solid cut faces, markers |
| `src/viewer/panels.js` | SVG section and borehole log rendering |
| `src/data/vocab.js` | Lexicon/RCS codes from file names, PIDs, live data.bgs.ac.uk client (JSON-LD + SPARQL) |
| `src/viewer/vocabCard.js` | The live Lexicon card in the inspect and layer-info popups |
| `src/viewer/viewerView.js` | Viewer page UI |
| `src/catalogue/catalogueView.js` | Landing page (Leaflet map + cards) |
| `scripts/mirror.mjs` | Optional data mirror |
| `Dockerfile`, `compose.yaml`, `docker/` | Container image: nginx, same-origin proxy, cache, security headers |
| `public/config.json` | Runtime settings (whether to use a same-origin proxy) |
| `docs/` | Documentation |

## Checking uploaded data

If a unit file is empty, all NUL bytes or not valid JSON, the viewer marks that unit as unavailable
and loads the rest. To check an upload, compare the object's ETag in MinIO with the local file's
MD5: for a normal (single-part) upload they are the same. See
[Known Data Issues](docs/2-specification/geo3d-format.md#known-data-issues).

## Credits

Model data and BGS Lexicon / Rock Classification Scheme content © UKRI British Geological Survey. Geo3D format and viewer concept: Polish Geological
Institute – National Research Institute. Basemap © OpenStreetMap contributors.
