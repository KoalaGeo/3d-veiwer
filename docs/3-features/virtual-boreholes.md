---
title: Virtual Boreholes
status: current
updated: 2026-12-22
---

# Virtual Boreholes

> A log of the modelled units at any point, drilled by clicking or by typing coordinates.

## Overview

A virtual borehole samples every visible unit at one easting and northing. It lists the units from
the top down, with elevations, thicknesses and depths below the modelled ground surface. The values
are the model's own values for the grid cell that contains the point, as drawn in the Cells view.

> **Note:** A geological model is an interpretation. Ground conditions at a real borehole may differ.

---

## Drilling

| Method | How |
|--------|-----|
| **Click** | Pick the borehole tool (B) and click the model |
| **Type** | Enter an easting and northing in the Boreholes panel and press **Drill at** |
| **From inspect** | Click a unit, then **Drill borehole here** |
| **From a section** | Click the section panel at any distance |

Each borehole gets a name (BH1, BH2, …), a coloured core and a pin in the 3D view.

---

## Log

```
BH1  E 341,581  N 398,495 · ground 26.85 m OD · TD 37.0 m      [Go to] [CSV] [×]

  26.8 ┬─┐   Unit                        Top     Base    Thick.  Depth
       │■│   Shirdley Hill Sand Formation 26.85   25.92   0.92    0.0–0.9
  24.6 ┼─┤   Main Till sheet              25.92   24.56   1.37    0.9–2.3
       │ │   Sherwood Sandstone Group     24.56  -10.13  34.69    2.3–37.0
 -10.1 ┴─┘
```

| Column | Meaning |
|--------|---------|
| Unit | Unit name, in its colour |
| Top, Base | Elevation in m OD |
| Thick. | Top minus base, in metres |
| Depth | Depth below the modelled ground surface, in metres |
| TD | Total depth: the base of the lowest unit below ground |

Units thinner than 1 mm are left out. If some units were still loading when you drilled, the log
says so; drill again for the full log.

---

## Actions

| Action | Description |
|--------|-------------|
| **Go to** | Centre the 3D view on the borehole |
| **CSV** | Download this borehole |
| **×** | Remove this borehole |
| **All as CSV** | Download every borehole in one file |
| **Clear all** | Remove every borehole |

---

## CSV Format

```csv
easting,northing,unit,top_mOD,base_mOD,thickness_m,depth_top_m,depth_base_m
341581.0,398495.0,Shirdley Hill Sand Formation,26.85,25.92,0.92,0,0.92
```

---

## Implementation

| Part | File |
|------|------|
| Sampling (`computeBorehole`) | `src/viewer/analysis.js` |
| The cell under a point (`SparseGrid.sample`) | `src/viewer/grid.js` |
| Log graphic (SVG) | `src/viewer/panels.js` |
| 3D core and pin | `src/viewer/scene.js` |

A borehole on the largest model (30 units) takes about 0.35 ms.
