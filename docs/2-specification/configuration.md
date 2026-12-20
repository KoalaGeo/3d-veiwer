---
title: Configuration
status: stable
updated: 2026-12-20
---

# Configuration

> The files and settings that control what the viewer lists and how it fetches data.

## Overview

| Setting | Where | Read by | Changes |
|---------|-------|---------|---------|
| `sources.json` | `public/sources.json` | Browser, at start | Which publishers are listed |
| `config.json` | `public/config.json`, or served by nginx | Browser, before any data | Whether to use a same-origin proxy |
| Container settings | Environment variables (`.env`) | nginx start-up script | Proxy, cache and upstream |
| Build settings | Build argument / repository variable | `docker build` / GitHub Actions | Optional data mirror |

---

## `sources.json`

The list of publishers. Each one has its own `projectsList.json`.

```json
{
  "sources": [
    {
      "id": "bgs",
      "name": "British Geological Survey",
      "shortName": "BGS",
      "projectsList": "https://osgeodev.bgs.ac.uk/api/v1/buckets/3ddata/objects/download?prefix=projectsList.json",
      "mirror": "data/bgs/projectsList.json",
      "prefer": "live",
      "homepage": "https://www.bgs.ac.uk"
    }
  ]
}
```

**Fields:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Short ID used in the viewer URL `#/model/<id>/<model>` |
| `name` | string | Yes | Shown on the catalogue page |
| `shortName` | string | No | Shown on cards |
| `projectsList` | URL | Yes | The publisher's catalogue |
| `mirror` | path | No | Copy built by `npm run mirror`, relative to the site |
| `prefer` | `live` or `mirror` | No | Which to try first (default `live`) |
| `homepage` | URL | No | Link to the publisher |

The publisher's server must allow this site in its CORS header, or the site must proxy it (see
[Data Access](../5-technical/data-access.md)). Vocabulary links appear only for `id: "bgs"`.

---

## `config.json`

Runtime settings for one deployment. The page reads it before it fetches any data.

```json
{ "liveProxy": "__live/" }
```

**Fields:**
| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `liveProxy` | relative path ending in `/`, or `null` | `null` | Prefix for proxied hosts: `<liveProxy><host><path>?<query>` |

**Rules:**
- The path is relative to the page, so the site also works under a sub-path
- Absolute URLs, `//host` and anything but letters, digits, `.`, `_`, `~`, `-` and `/` are ignored
- Only hosts in `PROXIED_HOSTS` (`src/data/catalogue.js`) go through the proxy; today that is `osgeodev.bgs.ac.uk`
- A missing or invalid file means "no proxy"

GitHub Pages serves `public/config.json` (`liveProxy: null`). The Docker image answers
`/config.json` itself, from `GEO3D_LIVE_PROXY`. `npm run dev` always uses its own proxy.

---

## Container Settings

Set these in `.env` (copy `.env.example`) or in the `environment` of `compose.yaml`.

| Variable | Default | Description |
|----------|---------|-------------|
| `GEO3D_PORT` | `8080` | Host port (Compose only) |
| `GEO3D_LIVE_PROXY` | `on` | `on`: proxy osgeodev at `/__live/`. `off`: the browser fetches osgeodev directly |
| `GEO3D_CACHE` | `on` | Keep proxied files in the `geo3d-cache` volume |
| `GEO3D_CACHE_TTL` | `1h` | How long a cached file is used before it is fetched again (`30m`, `1h`, `1d`) |
| `GEO3D_CACHE_MAX_SIZE` | `2g` | Largest the cache may grow (`500m`, `2g`) |
| `GEO3D_OSGEODEV_UPSTREAM` | `https://osgeodev.bgs.ac.uk` | Where the proxy sends requests (scheme and host only) |
| `GEO3D_DEV_PORT` | `5173` | Host port of the `dev` profile |

The container refuses to start, with a message, if a value has the wrong form.

---

## Build Settings

| Setting | Where | Default | Description |
|---------|-------|---------|-------------|
| `MIRROR_DATA` | Docker build argument | `false` | `true` copies the BGS data (~135 MB) into the image |
| `MIRROR_DATA` | GitHub repository variable | unset | `true` copies the data into the Pages site |

Check the data licence before you turn the mirror on: the BGS models say "All rights reserved".
