---
title: Features Overview
status: current
updated: 2026-12-22
---

# Features Overview

> Every feature, grouped by what it is for.

## Feature Map

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     GEO3D MODEL EXPLORER FEATURES                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────┐ │
│  │     CATALOGUE       │  │     3D VIEWER       │  │   BOREHOLES     │ │
│  ├─────────────────────┤  ├─────────────────────┤  ├─────────────────┤ │
│  │ • Footprint map     │  │ • Closed solids     │  │ • Click or type │ │
│  │ • Model cards       │  │ • Layer tree        │  │ • Graphic log   │ │
│  │ • Strata strip      │  │ • Opacity / solo    │  │ • 3D core       │ │
│  │ • Filter            │  │ • Slice box         │  │ • CSV export    │ │
│  │ • Live status       │  │ • Vertical exagg.   │  │ • Many at once  │ │
│  └─────────────────────┘  └─────────────────────┘  └─────────────────┘ │
│                                                                         │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────┐ │
│  │   CROSS-SECTIONS    │  │   VOCABULARIES      │  │   DEPLOYMENT    │ │
│  ├─────────────────────┤  ├─────────────────────┤  ├─────────────────┤ │
│  │ • Polyline          │  │ • BGS Lexicon card  │  │ • GitHub Pages  │ │
│  │ • Hover readout     │  │ • Rock type (RCS)   │  │ • Docker image  │ │
│  │ • 3D fence          │  │ • Name suggestions  │  │ • Same-origin   │ │
│  │ • Cut model         │  │ • Mismatch warning  │  │   proxy + cache │ │
│  │ • SVG / CSV export  │  │ • PID links         │  │ • Dev proxy     │ │
│  └─────────────────────┘  └─────────────────────┘  └─────────────────┘ │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Feature Categories

### [Catalogue](catalogue.md)
The landing page lists every model from every source.

| Feature | Description |
|---------|-------------|
| Footprint Map | Model extents on an OpenStreetMap basemap |
| Model Cards | Title, description and a strip of unit colours |
| Filter | Narrow the cards by text |
| Live Status | Says where the list came from, or why it could not load |

### [Model Viewer](model-viewer.md)
The 3D view of one model.

| Feature | Description |
|---------|-------------|
| Closed Solids | Each unit drawn with top, base and side walls |
| Layer Tree | Groups and units with show/hide, opacity, solo and info |
| Slice Box | Trim by easting, northing and elevation, with solid cut faces |
| Inspect | Click a unit for its name, depths and Lexicon entry |
| View Controls | Vertical exaggeration, reset, top view, screenshot, north arrow |

### [Virtual Boreholes](virtual-boreholes.md)
Logs at any point in the model.

| Feature | Description |
|---------|-------------|
| Drill | Click the model, type coordinates, or click a section |
| Log | Top, base, thickness and depth for each unit |
| 3D Core | A coloured core and pin in the scene |
| Export | CSV per borehole or for all boreholes |

### [Cross-sections](cross-sections.md)
Sections along any line.

| Feature | Description |
|---------|-------------|
| Polyline | Two or more points, clicked or typed |
| Section Panel | SVG with selectable vertical exaggeration |
| 3D Fence & Cursor | The section drawn in 3D, with a cursor that follows the mouse |
| Cut Model | Hide one side of a straight section |
| Export | SVG and CSV |

### [Vocabulary Lookup](vocabulary-lookup.md)
What each unit is, from the BGS vocabularies.

| Feature | Description |
|---------|-------------|
| Lexicon Card | Name, rank, age, parent unit, lithology, definition |
| Rock Type | Rock Classification Scheme entry when the file names one |
| Suggestions | Name matches when a code has no entry |
| Warnings | Shown when the matched name does not fit the layer |

### Deployment
Ways to run the viewer. See [Deployment](../5-technical/deployment.md) and [Docker](../5-technical/docker.md).

| Feature | Description |
|---------|-------------|
| GitHub Pages | Static build by GitHub Actions |
| Docker Image | nginx with a same-origin proxy, cache and security headers |
| Dev Proxy | `npm run dev` proxies the data for local work |
| Mirror | Optional copy of the data, off by default |

---

## Feature Status

| Feature | Status |
|---------|--------|
| Catalogue | ✅ |
| Model viewer | ✅ |
| Virtual boreholes | ✅ |
| Cross-sections | ✅ |
| Vocabulary lookup | ✅ |
| Docker image | ✅ |
| GitHub Pages | 🔄 Workflow ready; Pages not yet switched on |
| More publishers | 📋 |
