---
title: Principles
status: current
updated: 2026-12-20
---

# Principles

> Core ideas that guide how the Geo3D Model Explorer is built.

## Core Philosophy

### 1. Live-First

The viewer reads models from the publisher every time the page opens. Users always see the published
version, and nobody has to keep a copy in step.

- `projectsList.json`, `project.json` and `.g3d` files load straight from the source
- A copy of the data (the mirror) is optional and off by default
- Proxies (dev server, Docker) pass requests on; the Docker cache reuses a file for an hour by default, then fetches it again

### 2. Static-First

The site is plain HTML, JavaScript and CSS. It runs on GitHub Pages or any static host, and the
Docker image only adds nginx in front of the same files.

- No application server and no database
- All parsing, meshing and analysis run in the browser
- Heavy work runs in Web Workers so the page stays responsive

### 3. Boreholes and Sections First

Virtual boreholes and cross-sections are the most important tools. They get the most care, and the
3D view exists to support them.

- Boreholes and sections sample the same triangles that the 3D view draws, so 2D and 3D always agree
- Every result can be downloaded as CSV (and sections as SVG)
- Coordinates can be typed as well as clicked

### 4. Standards-Based

The viewer uses formats and identifiers that others already publish.

| Standard | Purpose |
|----------|---------|
| Geo3D (PGI) | Model catalogue, project and grid format |
| EPSG:27700 | British National Grid coordinates |
| SKOS | BGS Lexicon and Rock Classification Scheme concepts |
| BGS PIDs | `data.bgs.ac.uk/id/...` identifiers; `.html` opens the human page |
| SPARQL | Name search for unmatched Lexicon codes |

### 5. Honest About Uncertainty

A geological model is an interpretation. The viewer says so, and it never presents a guess as a fact.

- Lexicon codes inferred from file names are labelled as inferred
- Name suggestions are marked "suggestions, not confirmed"
- A unit whose name does not fit the layer gets a warning
- Corrupt or missing layers are reported and the rest of the model still loads

### 6. Respect the Data Licence

Model data and vocabulary content belong to their publishers. The viewer shows them to people; it
does not redistribute them by default.

- BGS model data: "© UKRI British Geological Survey. All rights reserved"
- BGS vocabularies: see the [BGS TDM policy](https://data.bgs.ac.uk/licences/tdm-policy.json)
- Anything that stores a copy (the mirror, the Docker cache) can be switched off

---

## Technology Choices

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Build | Vite | Fast builds, Web Worker bundling, relative base for sub-paths |
| 3D | three.js | Mature WebGL2 rendering with clipping planes |
| Map | Leaflet + proj4 | Small, and handles British National Grid footprints |
| Language | Plain JavaScript (ES modules) | No framework to learn or upgrade |
| Serving | nginx (Docker) | Static files plus a narrow, cached, same-origin proxy |
