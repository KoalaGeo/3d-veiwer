---
title: Use Cases
status: current
updated: 2026-12-20
---

# Use Cases

> Who uses the Geo3D Model Explorer, and what for.

## Target Users

### Primary: Geoscientists and Engineers

People who need to know what is under a site:
- Check the expected sequence and thicknesses at a point
- Draw a section along a route, such as a road, pipeline or tunnel
- Export results to use in reports and other software

### Secondary: Model Publishers

Geological surveys that publish Geo3D models and want a second, open viewer:
- Show all published models on one map
- Link each unit to its vocabulary entry
- Host it on GitHub Pages or their own servers

### Tertiary: Students and the Public

People exploring the geology beneath a place they know:
- Browse models on a map
- Rotate, slice and look inside a model
- Find out what a rock unit is

---

## Core Use Cases

### UC1: Virtual Borehole

**Actor:** Geoscientist
**Goal:** Know the units, depths and thicknesses at one location

**Scenario:**
1. The user opens a model from the catalogue
2. The user picks the virtual borehole tool (B) and clicks the model, or types an easting and northing
3. The viewer lists every unit at that point with top, base, thickness and depth below ground
4. The user downloads the log as CSV

**Value:** A first look at ground conditions in seconds, without GIS software

### UC2: Cross-section Along a Route

**Actor:** Engineer
**Goal:** See the units along a line

**Scenario:**
1. The user picks the cross-section tool (S) and clicks two or more points, or types them
2. The viewer draws the section with a chosen vertical exaggeration and a matching fence in 3D
3. The user hovers to read units and elevations, and clicks to drill a borehole on the line
4. The user downloads the section as SVG or CSV

**Value:** A section for any route, matched to the 3D model

### UC3: Identify a Unit

**Actor:** Student or geoscientist
**Goal:** Learn what a unit is

**Scenario:**
1. The user clicks a unit (inspect tool) or presses **info** in the layer tree
2. The viewer shows the BGS Lexicon entry: name, rank, age, parent unit, lithology and definition
3. The user follows the link to the full entry on the BGS vocabulary server

**Value:** Context from the authoritative vocabulary, one click from the model

### UC4: Host for an Organisation

**Actor:** Model publisher or IT team
**Goal:** Run the viewer on their own infrastructure

**Scenario:**
1. The team runs `docker compose up -d`
2. The image serves the site and proxies the model store on the same origin
3. Users open the viewer on the organisation's domain

**Value:** Works whatever the model store's CORS policy, with caching and security headers
