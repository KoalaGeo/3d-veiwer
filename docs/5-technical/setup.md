---
title: Setup Guide
status: current
updated: 2026-12-22
---

# Setup Guide

> Two paths: run the viewer, or work on it.

## Choose Your Path

| I want to... | Go to |
|--------------|-------|
| **Run the viewer on my machine or server** | [Docker](docker.md) |
| **Publish it on GitHub Pages** | [Deployment](deployment.md) |
| **Change the code** | [Developer Setup](#developer-setup) below |

---

## Developer Setup

### Prerequisites

| Tool | Version |
|------|---------|
| Node.js | 22 or later |
| npm | Comes with Node.js |
| A browser with WebGL2 | Any current Chrome, Edge, Firefox or Safari |

### Step 1: Install

```bash
git clone https://github.com/KoalaGeo/3d-veiwer.git
cd 3d-veiwer
npm install
```

### Step 2: Run the Dev Server

```bash
npm run dev
```

Open http://localhost:5173. The dev server proxies osgeodev at `/__live/osgeodev.bgs.ac.uk/`, so
requests stay on the same origin. That also works for publishers whose CORS header does not allow localhost.

> **Tip:** If you are behind an outbound proxy, set `HTTPS_PROXY`; the dev server proxy uses it.

### Step 3: Test and Build

```bash
npm test          # unit tests
npm run build     # static site in dist/
npm run preview   # serve dist/ with the same proxy
```

### With Docker Instead

The `dev` profile runs the same dev server in a container, with your working copy mounted:

```bash
docker compose --profile dev up dev     # http://localhost:5173
```

---

## Scripts

| Script | What it does |
|--------|--------------|
| `npm run dev` | Vite dev server with live reload and the data proxy |
| `npm test` | `node --test test/*.test.js` |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve `dist/` locally, with the data proxy |
| `npm run mirror` | Copy the BGS data into `public/data/` (optional; check the licence) |

---

## Project Layout

See [Architecture](../1-vision/architecture.md#directory-structure).

---

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| "Your browser was not allowed to read data from osgeodev.bgs.ac.uk" | CORS, on a host without a proxy | Use `npm run dev` or Docker; see [Data Access](data-access.md) |
| 502 from `/__live/` in dev | The dev server cannot reach osgeodev | Check your network, or set `HTTPS_PROXY` |
| "This browser does not support WebGL" | No WebGL2 | Use a current browser and enable hardware acceleration |
| One unit shows ⚠ | The file is empty or invalid at the source | See [Known Data Issues](../2-specification/geo3d-format.md#known-data-issues) |
