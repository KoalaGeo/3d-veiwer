# Geo3D Model Explorer Documentation

> A static web viewer for 3D geological models in the Geo3D format, with virtual boreholes and cross-sections.

## Quick Links

| I want to... | Go to |
|--------------|-------|
| Understand the project | [Principles](1-vision/principles.md) |
| See who it is for | [Use Cases](1-vision/use-cases.md) |
| See the architecture | [Architecture](1-vision/architecture.md) |
| Browse all features | [Features Overview](3-features/README.md) |
| Check the data format | [Geo3D Format](2-specification/geo3d-format.md) |
| Configure a deployment | [Configuration](2-specification/configuration.md) |
| Run it with Docker | [Docker](5-technical/docker.md) |
| Set up development | [Setup Guide](5-technical/setup.md) |
| Fix "blocked by CORS" | [Data Access](5-technical/data-access.md) |
| Check project status | [Milestones](4-roadmap/milestones.md) |

---

## Project Status

```
[■■■■■■■■■■] Phase 1: Core Viewer          ✅ Complete
[■■■■■■■■■■] Phase 2: Borehole & Section   ✅ Complete
[■■■■■■■■■■] Phase 3: Vocabulary Lookup    ✅ Complete
[■■■■■■■■■░] Phase 4: Deployment           🔄 In Progress (Pages not yet switched on)
[░░░░░░░░░░] Phase 5: More Publishers      📋 Planned
```

**Blocking issue:** osgeodev.bgs.ac.uk only allows the PGI site in its CORS header. The GitHub Pages
build cannot read the models until BGS changes that header. The Docker image and `npm run dev` work
today because they proxy the data. See [Data Access](5-technical/data-access.md).

---

## Feature Map

```
┌─────────────────────────────────────────────────────────────────┐
│                   GEO3D MODEL EXPLORER FEATURES                 │
├─────────────────────────────────────────────────────────────────┤
│  CATALOGUE          3D VIEWER           ANALYSIS                │
│  • Footprint Map    • Closed Solids     • Virtual Boreholes     │
│  • Model Cards      • Layer Tree        • Cross-sections        │
│  • Filter           • Slice Box         • 3D Fence & Cut        │
│  • Live Loading     • Vertical Exagg.   • CSV / SVG Export      │
│                                                                 │
│  VOCABULARIES       DATA ACCESS         DEPLOYMENT              │
│  • BGS Lexicon      • Live from source  • GitHub Pages          │
│  • Rock Types (RCS) • Same-origin Proxy • Docker + nginx        │
│  • Name Suggestions • Optional Mirror   • Dev Server Proxy      │
└─────────────────────────────────────────────────────────────────┘
```

See [Features Overview](3-features/README.md) for details.

---

## Documentation Structure

| Section | Purpose | Key Documents |
|---------|---------|---------------|
| [1-vision/](1-vision/) | Strategic direction | [Principles](1-vision/principles.md), [Use Cases](1-vision/use-cases.md), [Architecture](1-vision/architecture.md) |
| [2-specification/](2-specification/) | Data and configuration contracts | [Geo3D Format](2-specification/geo3d-format.md), [Configuration](2-specification/configuration.md) |
| [3-features/](3-features/) | Feature documentation | [Overview](3-features/README.md), [Boreholes](3-features/virtual-boreholes.md), [Sections](3-features/cross-sections.md), [Vocabulary](3-features/vocabulary-lookup.md) |
| [4-roadmap/](4-roadmap/) | Planning and status | [Milestones](4-roadmap/milestones.md), [Changelog](4-roadmap/CHANGELOG.md), [Backlog](4-roadmap/backlog.md) |
| [5-technical/](5-technical/) | Implementation and operations | [Setup](5-technical/setup.md), [Docker](5-technical/docker.md), [Deployment](5-technical/deployment.md), [Data Access](5-technical/data-access.md), [Testing](5-technical/testing.md), [Performance](5-technical/performance.md) |

---

## Key Concepts

| Concept | Description |
|---------|-------------|
| **Live-first** | Models load from the publisher when the page opens; no copy of the data is needed |
| **Static-first** | The site is plain files; any static host can serve it |
| **Geo3D format** | `projectsList.json` → `project.json` → `.g3d` grids of top and base elevations |
| **One geometry** | Boreholes and sections sample the same triangles that the 3D view draws |
| **Inferred codes** | Lexicon codes come from layer file names and are always labelled as inferred |

---

## Technology Stack

| Layer | Technology |
|-------|------------|
| Build | Vite 8, plain ES modules |
| 3D | three.js |
| Map | Leaflet, proj4 (EPSG:27700) |
| Sanitising | DOMPurify |
| Parsing and meshing | Web Workers |
| Hosting | GitHub Pages, or Docker (nginx) |
| Tests | `node --test` |

---

## Getting Started

```bash
# Build and run the Docker image
docker compose up -d          # http://localhost:8080

# Or develop with live reload
npm install
npm run dev                   # http://localhost:5173
```

See [Setup Guide](5-technical/setup.md) and [Docker](5-technical/docker.md) for details.

---

## Documentation Maintenance

| When... | Update... |
|---------|-----------|
| A feature is finished | Its page in `3-features/`, an entry in `4-roadmap/CHANGELOG.md`, and `4-roadmap/milestones.md` |
| A data or config contract changes | The page in `2-specification/`, and every page that links to it |
| New work is planned | `4-roadmap/backlog.md`, with a priority |
| Deployment or Docker settings change | `5-technical/docker.md`, `5-technical/deployment.md` and `.env.example` |

Use these status markers in headers and tables:

| Symbol | Meaning |
|--------|---------|
| ✅ | Complete |
| 🔄 | In Progress |
| ⚠️ | Needs Update |
| ❌ | Not Started |
| 📋 | Planned |
