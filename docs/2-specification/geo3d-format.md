---
title: Geo3D Data Format
status: stable
updated: 2026-12-22
---

# Geo3D Data Format

> The files the viewer reads, as BGS publishes them for the PGI Geo3D viewer.

## Design Principles

- **Three levels**: a catalogue, one project file per model, and one grid file per unit
- **Relative links**: projects and grids are found relative to the file that names them
- **Grids, not meshes**: each unit is a regular grid of top and base elevations
- **Plain JSON**: every file is JSON, so a browser can read it directly

The format is documented by BGS in
[geo3d-loader-documentation](https://github.com/BritishGeologicalSurvey/geo3d-loader-documentation).
This page describes what the viewer relies on.

---

## Output Files

### 1. `projectsList.json`

The catalogue of models from one publisher.

```json
{
  "resourceType": "projectsList",
  "items": [
    {
      "id": 67,
      "title": "Knowsley 3D Geological Model",
      "url": "https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/project.json",
      "description": "…"
    }
  ]
}
```

**Fields:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `items[].id` | number or string | Yes | Model ID, used in the viewer URL `#/model/<source>/<id>` |
| `items[].title` | string or language map | Yes | Model name |
| `items[].url` | string | Yes | `project.json` location: absolute (as BGS publishes it) or relative to this file |
| `items[].description` | string (HTML) | No | Shown on the card as plain text |

### 2. `<project>/project.json`

One model: its layers, grids, extent and coordinate system.

```json
{
  "layers": [
    { "id": "…", "type": "group", "label": { "en": "…" }, "weight": 1, "autoload": true },
    { "id": "…", "type": "model", "groupId": "…", "label": { "en": "…" }, "color": "#…", "weight": 2,
      "autoload": true,
      "src": { "format": "geus", "type": "sgrid", "dataType": "text",
               "indices": "assets/mgr.g3d", "voxelId": 2, "zScale": 1 } }
  ],
  "voxelGroups": [{ "id": 2, "origin": [338883, 395923], "size": [10, 10], "zScale": 1 }],
  "config": {
    "global": {
      "crs": "27700",
      "bbox": { "min": { "x": 338878, "y": 395918, "z": -10.84 }, "max": { "x": 344348, "y": 401258, "z": 50.63 } }
    },
    "features": { "scaleZ": { "config": { "min": 1, "max": 50, "default": 10, "step": 1 } } }
  }
}
```

Knowsley (model 67), shortened. The files carry more keys (rendering hints such as `aoEnabled`);
the table lists the ones the viewer uses.

**Fields the viewer reads:**
| Field | Description |
|-------|-------------|
| `layers[].type` | `group` (a heading in the layer tree) or `model` (a unit) |
| `layers[].label` | Text or language map; English is used when present |
| `layers[].color` | Unit colour |
| `layers[].groupId` | The group a unit belongs to |
| `layers[].weight` | Sort order, top of the sequence first |
| `layers[].autoload` | `false` loads the unit only when the user shows it |
| `layers[].src.indices` | Grid file, relative to `project.json` |
| `layers[].src.type` / `dataType` | Must be `sgrid` / `text`; other units are listed as unsupported |
| `layers[].src.voxelId` | Which `voxelGroups` entry gives the grid origin and cell size |
| `voxelGroups[]` | `origin` (centre of cell 0,0) and `size` (cell size in metres) |
| `config.global.crs` | `27700` or `EPSG:27700` for British National Grid |
| `config.global.bbox` | Model extent, used for the map footprint and camera |
| `config.features.scaleZ.config` | Vertical exaggeration slider range and default |

### 3. `<project>/assets/<unit>.g3d`

One unit: a flat JSON array of quadruples.

```json
[272, 512, 28.30, 28.21,  273, 512, 28.41, 28.25,  …]
```

| Position | Meaning |
|----------|---------|
| 1 | `i`: column index |
| 2 | `j`: row index |
| 3 | `top`: top elevation (m OD) |
| 4 | `base`: base elevation (m OD) |

Each record is one cell. Cell `(i, j)` is centred at `origin + (i × size_x, j × size_y)` and is
`size_x × size_y` wide, with one top and one base throughout. The origin is the centre of cell
(0, 0), half a cell inside the bounding box. In the BGS models, `top ≥ base` and no cell appears twice.

Draw the cells as flat-topped columns to show the data as it is, as the PGI Geo3D viewer does. A
surface joined through the cell centres looks smoother, but it ends half a cell inside every edge and
drops patches narrower than two cells. In Holderness, the 99-cell Levee unit disappears completely.

---

## URL Resolution

BGS serves files through a MinIO download endpoint, where the file path is a query parameter:

```
https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/project.json
```

A relative link such as `assets/mgr.g3d` must be resolved **inside** the `prefix` value, not
against the URL path. `resolveRef()` in `src/data/urls.js` does this:

```
…/download?prefix=067_Knowsley/project.json  +  assets/mgr.g3d
→ …/download?prefix=067_Knowsley/assets/mgr.g3d
```

Ordinary URLs resolve the normal way.

---

## BGS Catalogue at a Glance

| Property | Value |
|----------|-------|
| Models | 8 |
| Units (model layers) | 178 |
| Format | `geus` / `sgrid` / `text` for every unit |
| CRS | EPSG:27700 |
| Cell sizes | 10, 25, 50 and 200 m |
| Total size | About 135 MB uncompressed |

---

## Known Data Issues

None at present. If a unit file is empty, all NUL bytes or not valid JSON, the viewer marks that
unit as unavailable and loads the rest of the model.

### Resolved

| File | Issue | Resolution |
|------|-------|------------|
| `144_Somerset/assets/alv.g3d` | Stored as 1,701,547 NUL bytes: the upload on 2026-12-18 sent zeros (MinIO's ETag was the MD5 of an all-zero file) | Re-uploaded 2026-12-22; ETag now matches the source file |

### Checking an Upload

MinIO records the MD5 of the bytes it receives as the object's ETag (for single-part uploads, which
covers every file in this bucket). Compare it with the local file:

```bash
md5sum alv.g3d                                    # or, in PowerShell: Get-FileHash alv.g3d -Algorithm MD5
curl -s "https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects?prefix=144_Somerset/assets/alv.g3d"
```

A file that is all zeros on the server has the MD5 of that many zero bytes as its ETag.
