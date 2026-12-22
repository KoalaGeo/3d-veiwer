---
title: Changelog
status: current
updated: 2026-12-22
---

# Changelog

> Version history and completed features.

## 2026-12-22

### 3D View — Cell Columns
- Every grid cell is now drawn as a flat-topped column, as the data defines it and as the PGI Geo3D
  viewer shows it. The old surfaces joined cell centres, which ended each unit half a cell inside
  its edge and dropped patches under two cells wide: in Holderness the Levee unit (99 cells) was
  not drawn at all, and only a third of Worked Ground showed
- **Cells / Smooth** toolbar switch (key C) keeps the smooth surfaces as an option; remembered in
  the browser. Smooth meshes are built on first use and freed when you switch back
- Boreholes, sections and the inspect popup now report each cell's own values instead of values
  interpolated between cell centres. A borehole anywhere inside a cell finds every unit there
  (Holderness Levee: 99 of 99 cells, was 0)
- Sections step at every cell edge they cross

### Cross-Section Fixes
- The **Finish section** button reported "section line has zero length" and drew nothing. It passed
  the click event in place of the points. Enter and clicking the last point again were not affected
- Typing only point A in the section form drew a line to grid point 0, 0. It now asks for both points

### Data Access
- osgeodev.bgs.ac.uk now sends `Access-Control-Allow-Origin: *`, so the GitHub Pages build reads the
  models directly. Checked with all 8 models (178 layers) loaded from another origin with no proxy
- The "blocked" message no longer says that osgeodev only allows the PGI site

### Data
- `144_Somerset/assets/alv.g3d` re-uploaded to osgeodev; it had been stored as zeros by the
  2026-12-18 upload. All 178 unit files now load.
- Documented how to check an upload against MinIO's ETag

---

## 2026-12-21

### Deployment — Windows Fix
- Fixed the container stopping at start-up (exit code 127) when the repository was checked out
  with Windows (CRLF) line endings: the image build now strips them, and `.gitattributes` forces LF
- Settings with a trailing carriage return are cleaned before they are checked
- Compose no longer tries to pull `geo3d-model-viewer` from Docker Hub (`pull_policy: build`)

---

## 2026-12-20

### Deployment — Docker
- Added a multi-stage `Dockerfile`: Node build (with tests), then nginx as a non-root user
- Added a same-origin, read-only proxy for the osgeodev model store at `/__live/`, so the viewer
  works whatever osgeodev's CORS policy
- Added a proxy cache (1 hour by default, served stale if osgeodev is down) and gzip for model files
- Added security headers, including a Content-Security-Policy
- Added `compose.yaml` with a hardened `viewer` service and a `dev` profile, plus `.env.example`
- Added `config.json` runtime settings; the page reads it before fetching data
- Added this documentation tree

### Vocabulary Lookup
- Live BGS Lexicon card in the inspect popup and the layer tree (**info**)
- Rock Classification Scheme rock type when the file name carries one
- SPARQL name suggestions for unmatched codes; deprecated entries ranked last and tagged
- Warning when the Lexicon name does not fit the layer name
- RCS PIDs use `EarthMaterialClass/RockClassAll`

### Core Viewer, Boreholes and Sections
- Catalogue with map and cards, loading live from osgeodev
- 3D viewer with closed solids, layer tree, slice box and inspect tool
- Virtual boreholes and cross-sections with CSV/SVG export
- GitHub Pages workflow and optional data mirror
