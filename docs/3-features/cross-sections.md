---
title: Cross-sections
status: current
updated: 2026-12-22
---

# Cross-sections

> A vertical section along any line, drawn in 2D and in 3D.

## Overview

A cross-section samples every visible unit along a polyline. The section panel shows the units as
coloured bands against distance, and the 3D view shows the same line as a fence. Both use the same
geometry as the model, so they agree.

---

## Drawing a Section

| Method | How |
|--------|-----|
| **Click** | Pick the section tool (S), click two or more points, then finish |
| **Type** | Enter points in the Cross-section panel and press **Draw section** |

### Finishing and Editing

| Action | How |
|--------|-----|
| Finish | Click the last point again, press Enter, or press **Finish section** |
| Undo last point | Backspace, or **Undo point** |
| Cancel | Esc, or **Cancel** |

---

## Section Panel

| Feature | Description |
|---------|-------------|
| **Vertical exaggeration** | Fit, ×1, ×2, ×5, ×10, ×20, ×50 or ×100 |
| **Hover readout** | Distance, unit and elevations under the mouse, with a cursor in 3D |
| **Click to drill** | Click the panel to drill a [virtual borehole](virtual-boreholes.md) there |
| **3D fence** | Draws the section as a fence in the 3D view |
| **Cut model** | Hides the model on one side of a straight (two-point) section |
| **Flip side** | Keeps the other side of the cut |
| **SVG / CSV** | Download the section |

The line is cut wherever it crosses a cell edge, so each unit shows as a flat step per cell, exactly
as the cells are drawn in 3D. A line that would cross more than 6,000 cell edges is instead sampled
every half cell, up to 12,000 samples. CSV rows come in pairs: the start and end of each step.

---

## CSV Format

One row per sample, with a top and base column per unit. Empty cells mean the unit is absent there.

```csv
distance_m,easting,northing,<unit> top_mOD,<unit> base_mOD,…
<metres along the line>,<easting>,<northing>,<top>,<base>,…
```

---

## Implementation

| Part | File |
|------|------|
| Sampling (`computeSection`, `sampleCellSteps`, `samplePolyline`) | `src/viewer/analysis.js` |
| Section SVG | `src/viewer/panels.js` |
| Fence, cursor and cut plane | `src/viewer/scene.js` |
