---
title: Milestones
status: current
updated: 2026-12-22
---

# Milestones

> Major goals for the Geo3D Model Explorer, in the order they were built.

## Phase 1: Core Viewer ✅

*Completed: December 2026*

A working viewer for every BGS Geo3D model, loading live from osgeodev.

- [x] Catalogue with footprint map and cards
- [x] Geo3D loader with MinIO `?prefix=` resolution
- [x] Sparse grids and closed meshes built in Web Workers
- [x] Cell columns by default, as in the data; smooth surfaces as an option
- [x] Layer tree with show/hide, opacity and solo
- [x] Slice box with solid cut faces
- [x] Inspect tool, vertical exaggeration, north arrow, screenshots
- [x] Clear reporting of corrupt layers and CORS blocks

## Phase 2: Borehole & Section ✅

*Completed: December 2026*

The two most important tools.

- [x] Virtual boreholes by click or coordinates, with graphic log and CSV
- [x] Cross-sections along polylines, with SVG panel, 3D fence and CSV/SVG export
- [x] Hover readout linked to a 3D cursor; click a section to drill
- [x] Cut the model along a straight section
- [x] Values sampled on the same triangles as the 3D view

## Phase 3: Vocabulary Lookup ✅

*Completed: December 2026*

Live links from units to the BGS vocabularies.

- [x] Lexicon and RCS codes inferred from file names
- [x] PID links (`.html` → vocab.bgs.ac.uk)
- [x] Live card from data.bgs.ac.uk: name, rank, age, parent, lithology, definition
- [x] Name suggestions by SPARQL for unmatched codes
- [x] Warning when the matched name does not fit the layer

## Phase 4: Deployment 🔄

*In Progress: December 2026*

Running the viewer for real users.

- [x] GitHub Pages workflow (build, test, deploy)
- [x] Docker image with same-origin proxy, cache and security headers
- [x] Docker Compose with a dev profile
- [ ] GitHub Pages switched on and `main` updated
- [x] osgeodev sends `Access-Control-Allow-Origin: *` (2026-12-22)
- [ ] Image published to a registry

## Phase 5: More Publishers 📋

*Planned*

- [ ] A second Geo3D source in `sources.json`
- [ ] Vocabulary links for publishers other than BGS
- [ ] Support for Geo3D variants other than `sgrid` / `text`
