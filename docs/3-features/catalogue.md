---
title: Catalogue
status: current
updated: 2026-12-20
---

# Catalogue

> The landing page: every model from every source, on a map and as cards.

## Overview

The catalogue reads `sources.json`, then each source's `projectsList.json`, then each model's
`project.json` for its extent. Everything loads live when the page opens.

---

## Page (`#/`)

### Features

| Feature | Description |
|---------|-------------|
| **Footprint Map** | Each model's bounding box, drawn on OpenStreetMap with Leaflet |
| **Model Cards** | Title, description (as plain text) and a strip of unit colours |
| **Filter** | Type to narrow the cards |
| **Status Line** | For example "8 models · read live from osgeodev.bgs.ac.uk" |
| **Error Banner** | Explains a CORS block and how to fix it |

### Footprints

Footprints come from `config.global.bbox` in each `project.json`. The viewer converts them from
EPSG:27700 to WGS 84 with proj4. Clicking a footprint or a card opens the model.

---

## Loading Order

```
sources.json → projectsList.json (live, then mirror if configured) → cards
                                 └→ project.json per model → footprints and colour strips
```

The model list appears first; footprints and colour strips fill in as each `project.json` arrives.

---

## Errors

| Situation | What the user sees |
|-----------|--------------------|
| Browser blocked by CORS | A banner naming the host and the header it must send |
| HTTP error | The status code and the URL |
| Invalid JSON | "The data could not be read" with the parser message |
| No WebGL2 (when opening a model) | A message that the browser cannot show 3D |
