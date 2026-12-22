---
title: Model Viewer
status: current
updated: 2026-12-22
---

# Model Viewer

> The 3D view of one model, with its layer tree, slice box and inspect tool.

## Overview

Opening `#/model/<source>/<id>` loads the model's units in a pool of 2–4 Web Workers. Each worker
fetches a `.g3d` file and parses it into a sparse grid. Units appear as they finish, and a
progress box reports any that fail.

---

## Cells and Smooth

| View | What it draws |
|------|---------------|
| **Cells** (default) | Every grid cell as a flat-topped column, from its base to its top, as in the model data. Patches one cell wide show up. |
| **Smooth** | Surfaces joined through the cell centres, with side walls. Softer, but each unit ends half a cell inside its edge and patches narrower than two cells are not drawn. |

Switch with the **Cells / Smooth** buttons in the toolbar or the C key. The choice is remembered in
the browser. Smooth surfaces are built in the workers the first time you switch, and freed when you
switch back.

Boreholes, sections and the inspect popup always report the cell values, as drawn in the Cells view.
In the Smooth view, clicking picks the smooth surface you see, then reports the cell under that point.

---

## Layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Models  Title   [Inspect][Borehole][Section]  Vertical ─○─ [Cells|Smooth] │
├───────────────┬──────────────────────────────────────────────────────┤
│ Layers│Slice│About │                                      (N)        │
│ ▾ Group  [✓]  │                3D view                               │
│   ■ Unit [✓]  │                                                      │
│   ■ Unit [✓]  │  E … N … Z … · unit name                             │
│               ├──────────────────────────────────────────────────────┤
│               │ Cross-section │ Boreholes                     drawer │
└───────────────┴──────────────────────────────────────────────────────┘
```

---

## Layer Tree (Layers tab)

| Control | Description |
|---------|-------------|
| Group checkbox | Show or hide every unit in the group |
| Unit checkbox | Show or hide one unit; hidden units with `autoload: false` load when first shown |
| Opacity slider | Per-unit transparency (shown on hover) |
| **solo** | Show only this unit |
| **info** | Unit details and the [Lexicon card](vocabulary-lookup.md) |
| Show all / Hide all | Every unit at once |

---

## Slice Box (Slice tab)

The slice box trims the model by easting, northing and elevation. Cut faces are drawn solid in
each unit's colour, so you can look inside without gaps. **Reset slice** restores the full extent.

---

## Inspect Tool (I)

Click a unit to see:

| Field | Description |
|-------|-------------|
| Easting, Northing | Where you clicked |
| Top, Base, Thickness | The unit at that point, in m OD |
| BGS Lexicon | The live [vocabulary card](vocabulary-lookup.md) |
| Actions | **Drill borehole here**, **Hide layer** |

Picks respect the slice box and the section cut.

---

## View Controls

| Control | Description |
|---------|-------------|
| Vertical × | Vertical exaggeration; range and default come from `project.json` |
| ⊙ | View from above |
| ⟲ (R) | Reset view to fit the whole model |
| ⧉ | Save a screenshot |
| ? | Help |
| North arrow | Turns with the camera |
| Status bar | Easting, northing, elevation and unit under the mouse |

### Mouse

| Action | Effect |
|--------|--------|
| Left drag | Rotate |
| Right drag, or Shift + drag | Pan |
| Wheel | Zoom |
| Click (moves less than 5 px) | Use the current tool |

### Keyboard

| Key | Action |
|-----|--------|
| I | Inspect tool |
| B | Virtual borehole tool |
| S | Cross-section tool |
| R | Reset view |
| C | Switch between Cells and Smooth |
| Enter | Finish the section being drawn |
| Backspace | Remove the last section point |
| Esc | Close help, cancel the section, or close the popup |

---

## About Tab

The model's description (sanitised), its extent, grid size, CRS and a link to the source data.
